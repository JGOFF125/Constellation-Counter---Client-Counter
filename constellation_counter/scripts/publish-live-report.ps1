param(
    [string]$Date
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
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

try {
    $culture = [Globalization.CultureInfo]::InvariantCulture
    $clock = [TimeZoneInfo]::FindSystemTimeZoneById('Mountain Standard Time')
    $now = [TimeZoneInfo]::ConvertTimeFromUtc([DateTime]::UtcNow, $clock)
    if (-not $Date) { $Date = $now.ToString('yyyy-MM-dd', $culture) }
    $day = [DateTime]::ParseExact($Date, 'yyyy-MM-dd', $culture)
    if ($day -gt $now.Date) { throw 'Report date is in the future' }
    $from = $day.AddHours(9)
    $cutoff = $day.AddHours(16)
    if ($day -eq $now.Date -and $now -lt $cutoff) {
        $cutoff = $day.AddMinutes([Math]::Floor($now.TimeOfDay.TotalMinutes / 15) * 15)
    }
    if ($cutoff -le $from) { return }

    # Leo solo los intervalos completos del dia con la cuenta de lectura
    $schema = Quote-Identifier (Require-Setting 'SPARK_SQL_SCHEMA')
    $view = Quote-Identifier (Require-Setting 'SPARK_SQL_VIEW')
    $config = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
    $config['Data Source'] = Require-Setting 'SPARK_SQL_SERVER'
    $config['Initial Catalog'] = Require-Setting 'SPARK_SQL_DATABASE'
    $config['User ID'] = Require-Setting 'SPARK_SQL_USER'
    $config['Password'] = Require-Setting 'SPARK_SQL_PASSWORD'
    $config['Encrypt'] = $true
    $config['TrustServerCertificate'] = $false
    $config['Connect Timeout'] = 15
    $config['Persist Security Info'] = $false
    $sql = New-Object System.Data.SqlClient.SqlConnection $config.ConnectionString
    $stage = 'SQL Server'
    try {
        $sql.Open()
        $command = $sql.CreateCommand()
        $command.CommandTimeout = 60
        $command.CommandText = @"
SELECT CONVERT(char(19), ScanTime, 120), ReportGroup, Qty
FROM $schema.$view
WHERE ScanTime >= @From AND ScanTime < @Cutoff;
"@
        $command.Parameters.Add('@From', [System.Data.SqlDbType]::DateTime).Value = $from
        $command.Parameters.Add('@Cutoff', [System.Data.SqlDbType]::DateTime).Value = $cutoff
        $reader = $command.ExecuteReader()
        try {
            $tickets = @(while ($reader.Read()) {
                @{ ScanTime = $reader.GetString(0); ReportGroup = $reader.GetString(1); Qty = $reader.GetInt32(2) }
            })
        } finally { $reader.Dispose(); $command.Dispose() }
    } finally { $sql.Dispose() }

    # Recibo los conteos de las puertas que Spark quiere usar
    $stage = 'Traf-Sys feed'
    $trafficIntervalMinutes = 15
    $openingOccupancy = $null
    $trafficSource = $env:SPARK_TRAFFIC_SOURCE
    if ($trafficSource -eq 'trafsys') {
        $trafficIntervalMinutes = 60
        $locationJson = Require-Setting 'TRAFSYS_LOCATIONS'
        if (-not $locationJson.TrimStart().StartsWith('[')) { throw 'TRAFSYS_LOCATIONS must be a JSON array' }
        $locations = @(ConvertFrom-Json -InputObject $locationJson)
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

    foreach ($row in $tickets) {
        if ($row.ScanTime -notmatch "^$Date (09|1[0-5]):(00|15|30|45):00$" -or
            [string]::IsNullOrWhiteSpace($row.ReportGroup) -or $row.Qty -lt 0) {
            throw 'Invalid ticket scan row'
        }
    }
    $report = @{
        schemaVersion = 1
        date = $Date
        collectedAt = [DateTime]::UtcNow.ToString('o', $culture)
        ticketRows = $tickets
        traffic = $traffic
        trafficIntervalMinutes = $trafficIntervalMinutes
    }
    if ($null -ne $openingOccupancy) {
        if ($openingOccupancy -isnot [ValueType] -or [string]$openingOccupancy -notmatch '^\d+$' -or $openingOccupancy -gt 9007199254740991) {
            throw 'Invalid opening occupancy'
        }
        $report.openingOccupancy = [long]$openingOccupancy
    }

    # Reemplazo el reporte del dia solo cuando las dos fuentes respondieron
    $stage = 'Azure Blob upload'
    $container = Require-Https (Require-Setting 'LIVE_BLOB_CONTAINER_URL')
    if ($container.Query) { throw 'Provide the storage container URL without a query string' }
    $destination = $container.AbsoluteUri.TrimEnd('/') + '/' + $Date + '.json?' +
        (Require-Setting 'LIVE_BLOB_WRITE_SAS').TrimStart('?')
    $body = [Text.Encoding]::UTF8.GetBytes(($report | ConvertTo-Json -Depth 5 -Compress))
    $null = Invoke-WebRequest -UseBasicParsing -Uri $destination -Method Put -Body $body -ContentType 'application/json' -MaximumRedirection 0 -TimeoutSec 30 -Headers @{
        'x-ms-blob-type' = 'BlockBlob'
        'x-ms-version' = '2023-11-03'
    }
    Write-Output "Published report for $Date with $($traffic.Count) attendance intervals and $($tickets.Count) ticket rows"
} catch {
    if (-not $stage) { $stage = 'collector configuration' }
    $kind = $_.Exception.GetType().Name
    throw "Live report failed during ${stage} (${kind})"
}

