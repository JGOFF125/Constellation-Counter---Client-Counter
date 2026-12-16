# Funciones compartidas para las pruebas y el reporte automatico
. (Join-Path $PSScriptRoot 'trafsys-traffic.ps1')

function Require-Setting([string]$Name) {
    $value = [Environment]::GetEnvironmentVariable($Name)
    if ([string]::IsNullOrWhiteSpace($value)) { throw "Missing setting $Name" }
    return $value
}

function Require-Https([string]$Value) {
    $uri = [Uri]$Value
    if (-not $uri.IsAbsoluteUri -or $uri.Scheme -ne 'https' -or $uri.UserInfo -or $uri.Fragment) {
        throw 'Use an HTTPS endpoint without embedded credentials'
    }
    return $uri
}

function Quote-Identifier([string]$Name) {
    if ($Name -notmatch '^[A-Za-z_][A-Za-z0-9_]*$') { throw 'Invalid SQL schema or view name' }
    return "[$Name]"
}


function Get-ReportWindow {
    param([string]$Date, [datetime]$NowUtc = [DateTime]::UtcNow, [switch]$PreviousDay)
    $culture = [Globalization.CultureInfo]::InvariantCulture
    $clock = [TimeZoneInfo]::FindSystemTimeZoneById('Mountain Standard Time')
    $now = [TimeZoneInfo]::ConvertTimeFromUtc($NowUtc, $clock)
    if (-not $Date) {
        $selected = $now.Date
        if ($PreviousDay) { $selected = $selected.AddDays(-1) }
        $Date = $selected.ToString('yyyy-MM-dd', $culture)
    }
    $day = [DateTime]::ParseExact($Date, 'yyyy-MM-dd', $culture)
    if ($day -gt $now.Date) { throw 'Report date is in the future' }
    $from = $day.AddHours(9)
    $cutoff = $day.AddHours(16)
    if ($day -eq $now.Date -and $now -lt $cutoff) {
        $cutoff = $day.AddMinutes([Math]::Floor($now.TimeOfDay.TotalMinutes / 15) * 15)
    }
    @{ Date = $Date; Day = $day; From = $from; Cutoff = $cutoff; HasIntervals = ($cutoff -gt $from) }
}

function Assert-SparkTicketRows($Tickets, $Window) {
    $date = $Window.Date
    if ($Tickets.Count -gt 50000) { throw 'Too many ticket rows' }
    foreach ($row in $Tickets) {
        if ($row.ScanTime -cnotmatch "^$date (09|1[0-5]):(00|15|30|45):00$" -or
            [string]::IsNullOrWhiteSpace($row.ReportGroup) -or
            $row.Qty -isnot [ValueType] -or [string]$row.Qty -notmatch '^\d+$' -or
            $row.Qty -gt 9007199254740991) { throw 'Invalid ticket scan row' }
        if ($null -ne $row.ScannedNetCents -and ([string]$row.ScannedNetCents -notmatch '^\d+$' -or
            $row.ScannedNetCents -gt 9007199254740991 -or ($row.Qty -eq 0 -and $row.ScannedNetCents -ne 0))) {
            throw 'Invalid scanned amount'
        }
        $start = [DateTime]::ParseExact($row.ScanTime, 'yyyy-MM-dd HH:mm:ss', [Globalization.CultureInfo]::InvariantCulture)
        if ($start -lt $Window.From -or $start.AddMinutes(15) -gt $Window.Cutoff) { throw 'Unfinished ticket interval' }
    }
}

function Get-SparkSqlConnectionString {
    $config = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
    $config['Data Source'] = Require-Setting 'SPARK_SQL_SERVER'
    $config['Initial Catalog'] = Require-Setting 'SPARK_SQL_DATABASE'
    $auth = $env:SPARK_SQL_AUTH
    if ($auth -eq 'integrated') {
        $config['Integrated Security'] = $true
    } elseif (-not $auth -or $auth -eq 'sql') {
        $config['User ID'] = Require-Setting 'SPARK_SQL_USER'
        $config['Password'] = Require-Setting 'SPARK_SQL_PASSWORD'
    } else { throw 'Choose sql or integrated for SPARK_SQL_AUTH' }
    $config['Encrypt'] = $true
    $config['TrustServerCertificate'] = $false
    $config['Connect Timeout'] = 15
    $config['Persist Security Info'] = $false
    $config.ConnectionString
}

function Get-SparkTicketRows($Window) {
    $from = $Window.From
    $cutoff = $Window.Cutoff
    # Leo solo los intervalos completos del dia con la cuenta de lectura
    $schema = Quote-Identifier (Require-Setting 'SPARK_SQL_SCHEMA')
    $view = Quote-Identifier (Require-Setting 'SPARK_SQL_VIEW')
    $connectionString = Get-SparkSqlConnectionString
    $sql = New-Object System.Data.SqlClient.SqlConnection $connectionString
    try {
        $sql.Open()
        $command = $sql.CreateCommand()
        $command.CommandTimeout = 60
        $amountColumn = ''
        if ($env:SPARK_SQL_NET_COLUMN) {
            $amountColumn = ', ' + (Quote-Identifier $env:SPARK_SQL_NET_COLUMN)
        }
        $command.CommandText = @"
SELECT CONVERT(char(19), ScanTime, 120), ReportGroup, Qty, AccessCodeName$amountColumn
FROM $schema.$view
WHERE ScanTime >= @From AND ScanTime < @Cutoff;
"@
        $command.Parameters.Add('@From', [System.Data.SqlDbType]::DateTime).Value = $from
        $command.Parameters.Add('@Cutoff', [System.Data.SqlDbType]::DateTime).Value = $cutoff
        $reader = $command.ExecuteReader()
        try {
            $tickets = @(while ($reader.Read()) {
                $ticket = @{ ScanTime = $reader.GetString(0); ReportGroup = $reader.GetString(1); Qty = [long]$reader.GetValue(2) }
                if ($amountColumn) {
                    $amount = $reader.GetValue(4)
                    if ($amount -isnot [int] -and $amount -isnot [long]) { throw 'Expected integer cents for each scan row' }
                    $ticket.ScannedNetCents = $amount
                } elseif ($ticket.ReportGroup.Trim() -eq 'ADM-PAID' -and -not $reader.IsDBNull(3)) {
                    $ticket.AccessCodeName = $reader.GetString(3)
                }
                $ticket
            })
        } finally { $reader.Dispose(); $command.Dispose() }
    } finally { $sql.Dispose() }


    Assert-SparkTicketRows $tickets $Window
    $tickets
}

function Get-SparkTraffic($Window) {
    $culture = [Globalization.CultureInfo]::InvariantCulture
    $Date = $Window.Date
    $day = $Window.Day
    $cutoff = $Window.Cutoff
    # Recibo los conteos de las puertas que Spark quiere usar
    $trafficIntervalMinutes = 15
    $openingOccupancy = $null
    $trafficSource = $env:SPARK_TRAFFIC_SOURCE
    if ($trafficSource -eq 'trafsys') {
        $trafficIntervalMinutes = 60
        $locationJson = Require-Setting 'TRAFSYS_LOCATIONS'
        if (-not $locationJson.TrimStart().StartsWith('[')) { throw 'TRAFSYS_LOCATIONS must be a JSON array' }
        $decodedLocations = ConvertFrom-Json -InputObject $locationJson
        $locations = @($decodedLocations)
        if ($locations.Count -eq 0 -or @($locations | Where-Object { $_ -isnot [string] }).Count -gt 0) {
            throw 'Choose at least one Traf-Sys entrance location'
        }
        $traffic = @(Get-TrafSysTraffic -Day $day -Cutoff $cutoff -SiteCode (Require-Setting 'TRAFSYS_SITE_CODE') `
            -Locations $locations -Username (Require-Setting 'TRAFSYS_USERNAME') -Password (Require-Setting 'TRAFSYS_PASSWORD'))
        if (-not [string]::IsNullOrWhiteSpace($env:TRAFSYS_OPENING_OCCUPANCY)) {
            if ($env:TRAFSYS_OPENING_OCCUPANCY -cnotmatch '^\d+$') { throw 'Invalid opening occupancy' }
            $openingOccupancy = [long]$env:TRAFSYS_OPENING_OCCUPANCY
        }
    } elseif (-not $trafficSource -or $trafficSource -eq 'json') {
        $endpoint = Require-Https (Require-Setting 'SPARK_TRAFFIC_URL')
        $url = New-Object UriBuilder $endpoint
        if ($url.Query) { throw 'Provide the traffic endpoint without a query string' }
        $url.Query = "date=$Date"
        $trafficHeaders = @{ Accept = 'application/json' }
        if ($env:SPARK_TRAFFIC_TOKEN) { $trafficHeaders.Authorization = "Bearer $env:SPARK_TRAFFIC_TOKEN" }
        $feed = Invoke-RestMethod -UseBasicParsing -Uri $url.Uri -Headers $trafficHeaders -MaximumRedirection 0 -TimeoutSec 30
        if ($feed.date -cne $Date -or $null -eq $feed.records -or $feed.records -isnot [System.Array]) {
            throw 'Unexpected response from traffic feed'
        }
        $seen = @{}
        $traffic = @(foreach ($row in $feed.records) {
            if ($row.time -cnotmatch '^(09|1[0-5]):(00|15|30|45)$' -or
                $row.entrants -isnot [ValueType] -or $row.exits -isnot [ValueType] -or
                [string]$row.entrants -notmatch '^\d+$' -or [string]$row.exits -notmatch '^\d+$') {
                throw 'Invalid interval from traffic feed'
            }
            if (($day + [TimeSpan]::ParseExact($row.time, 'hh\:mm', $culture)) -ge $cutoff) { continue }
            if ($seen.ContainsKey($row.time)) { throw 'Duplicate interval from traffic feed' }
            $seen[$row.time] = $true
            @{ time = $row.time; entrants = [long]$row.entrants; exits = [long]$row.exits }
        })
        $openingOccupancy = $feed.openingOccupancy
    } else {
        throw 'Choose trafsys or json for SPARK_TRAFFIC_SOURCE'
    }


    @{ Rows = $traffic; IntervalMinutes = $trafficIntervalMinutes; OpeningOccupancy = $openingOccupancy }
}

function Assert-SparkTraffic($Traffic, $Window) {
    if ($Traffic.IntervalMinutes -notin @(15, 60)) { throw 'Invalid traffic interval length' }
    if ($Traffic.Rows.Count -eq 0 -and $Window.Cutoff -ge $Window.From.AddMinutes($Traffic.IntervalMinutes)) {
        throw 'No entrance readings for any completed interval'
    }
    if ($Traffic.Rows.Count -gt (420 / $Traffic.IntervalMinutes)) { throw 'Too many traffic intervals' }
    $seen = @{}
    foreach ($row in $Traffic.Rows) {
        if ($row.time -cnotmatch '^(09|1[0-5]):(00|15|30|45)$' -or
            ($Traffic.IntervalMinutes -eq 60 -and $row.time -cnotmatch ':00$') -or
            $row.entrants -isnot [ValueType] -or [string]$row.entrants -notmatch '^\d+$' -or
            $row.exits -isnot [ValueType] -or [string]$row.exits -notmatch '^\d+$' -or
            $row.entrants -gt 9007199254740991 -or $row.exits -gt 9007199254740991) {
            throw 'Invalid traffic interval'
        }
        $start = $Window.Day + [TimeSpan]::ParseExact($row.time, 'hh\:mm', [Globalization.CultureInfo]::InvariantCulture)
        if ($start -lt $Window.From -or $start.AddMinutes($Traffic.IntervalMinutes) -gt $Window.Cutoff -or $seen.ContainsKey($row.time)) {
            throw 'Repeated or unfinished traffic interval'
        }
        $seen[$row.time] = $true
    }
    $opening = $Traffic.OpeningOccupancy
    if ($null -ne $opening -and ($opening -isnot [ValueType] -or [string]$opening -notmatch '^\d+$' -or $opening -gt 9007199254740991)) {
        throw 'Invalid opening occupancy'
    }
}

function New-SparkReport {
    param($Window, [object[]]$Tickets, $Traffic, [datetime]$CollectedAtUtc = [DateTime]::UtcNow)
    Assert-SparkTicketRows $Tickets $Window
    Assert-SparkTraffic $Traffic $Window
    $report = @{
        schemaVersion = 1
        date = $Window.Date
        collectedAt = $CollectedAtUtc.ToUniversalTime().ToString('o', [Globalization.CultureInfo]::InvariantCulture)
        ticketRows = @($Tickets)
        ticketCutoff = $Window.Cutoff.ToString('HH:mm', [Globalization.CultureInfo]::InvariantCulture)
        traffic = @($Traffic.Rows)
        trafficIntervalMinutes = $Traffic.IntervalMinutes
    }
    if ($null -ne $Traffic.OpeningOccupancy) { $report.openingOccupancy = [long]$Traffic.OpeningOccupancy }
    $report
}

function Publish-SparkReport($Report) {
    $Date = $Report.date
    # Reemplazo el reporte del dia solo cuando las dos fuentes respondieron
    $container = Require-Https (Require-Setting 'LIVE_BLOB_CONTAINER_URL')
    if ($container.Query) { throw 'Provide the storage container URL without a query string' }
    $destination = $container.AbsoluteUri.TrimEnd('/') + '/' + $Date + '.json?' +
        (Require-Setting 'LIVE_BLOB_WRITE_SAS').TrimStart('?')
    $body = [Text.Encoding]::UTF8.GetBytes(($Report | ConvertTo-Json -Depth 5 -Compress))
    $null = Invoke-WebRequest -UseBasicParsing -Uri $destination -Method Put -Body $body -ContentType 'application/json' -MaximumRedirection 0 -TimeoutSec 30 -Headers @{
        'x-ms-blob-type' = 'BlockBlob'
        'x-ms-version' = '2023-11-03'
    }

}
