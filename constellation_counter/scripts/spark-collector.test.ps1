param([Parameter(Mandatory = $true)][string]$FixturePath)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'spark-collector.ps1')
. (Join-Path $PSScriptRoot 'spark-configuration.ps1')

function Assert-Equal($Actual, $Expected) {
    if ($Actual -cne $Expected) { throw "Expected $Expected but got $Actual" }
}
function Assert-Fails([scriptblock]$Action) {
    $failed = $false
    try { & $Action | Out-Null } catch { $failed = $true }
    Assert-Equal $failed $true
}
function Utc([string]$Value) { [DateTimeOffset]::Parse($Value).UtcDateTime }

# Pruebo el horario de Calgary en invierno y verano
$window = Get-ReportWindow -Date '2026-01-15' -NowUtc (Utc '2026-01-15T19:07:00Z')
Assert-Equal $window.Cutoff.Hour 12
Assert-Equal $window.Cutoff.Minute 0
$summer = Get-ReportWindow -Date '2026-07-08' -NowUtc (Utc '2026-07-08T16:19:00Z')
Assert-Equal $summer.Cutoff.Hour 10
Assert-Equal $summer.Cutoff.Minute 15
Assert-Equal (Get-ReportWindow -Date '2026-01-15' -NowUtc (Utc '2026-01-15T15:00:00Z')).HasIntervals $false
Assert-Equal (Get-ReportWindow -PreviousDay -NowUtc (Utc '2026-01-16T04:00:00Z')).Date '2026-01-14'
Assert-Fails { Get-ReportWindow -Date '2026-01-16' -NowUtc (Utc '2026-01-15T19:07:00Z') }

$directory = Join-Path ([System.IO.Path]::GetTempPath()) ('spark-test-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $directory
try {
    $settings = Join-Path $directory 'settings.json'
    @{
        SPARK_SQL_SERVER = 'synthetic-sql.example.invalid'; SPARK_SQL_DATABASE = 'Synthetic'
        SPARK_SQL_SCHEMA = 'dbo'; SPARK_SQL_VIEW = 'SyntheticView'; SPARK_SQL_AUTH = 'integrated'
        SPARK_TRAFFIC_SOURCE = 'trafsys'; TRAFSYS_SITE_CODE = '001'
        TRAFSYS_LOCATIONS = @('North', 'South'); TRAFSYS_OPENING_OCCUPANCY = 4
        LIVE_BLOB_CONTAINER_URL = 'https://synthetic-storage.example.invalid/reports'
    } | ConvertTo-Json | Set-Content -LiteralPath $settings -Encoding UTF8
    Import-SparkConfiguration $settings
    Assert-Equal $env:TRAFSYS_SITE_CODE '001'
    Assert-Equal $env:TRAFSYS_LOCATIONS '["North","South"]'

    $sqlConfig = New-Object System.Data.SqlClient.SqlConnectionStringBuilder (Get-SparkSqlConnectionString)
    Assert-Equal $sqlConfig.IntegratedSecurity $true
    Assert-Equal $sqlConfig.Encrypt $true
    Assert-Equal $sqlConfig.TrustServerCertificate $false
    $env:SPARK_SQL_AUTH = 'sql'
    $env:SPARK_SQL_USER = 'synthetic-user'; $env:SPARK_SQL_PASSWORD = 'fixture-only-password'
    $sqlConfig = New-Object System.Data.SqlClient.SqlConnectionStringBuilder (Get-SparkSqlConnectionString)
    Assert-Equal $sqlConfig.IntegratedSecurity $false
    Assert-Equal $sqlConfig.UserID 'synthetic-user'
    Assert-Equal $sqlConfig.Encrypt $true

    $invalidConfig = Join-Path $directory 'invalid.json'
    '{"TRAFSYS_PASSWORD":"fixture-only"}' | Set-Content -LiteralPath $invalidConfig
    Assert-Fails { Import-SparkConfiguration $invalidConfig }

    # Compruebo el almacén opcional de Windows sin usar ninguna clave real
    if ([Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT) {
        $credential = [pscredential]::new('fixture-user', (ConvertTo-SecureString 'fixture-one' -AsPlainText -Force))
        Save-SparkCredential $directory 'trafsys.clixml' $credential
        Import-SparkSecrets $directory 'Traffic'
        Assert-Equal $env:TRAFSYS_PASSWORD 'fixture-one'
        $rotated = [pscredential]::new('fixture-user', (ConvertTo-SecureString 'fixture-two' -AsPlainText -Force))
        Save-SparkCredential $directory 'trafsys.clixml' $rotated
        Import-SparkSecrets $directory 'Traffic'
        Assert-Equal $env:TRAFSYS_PASSWORD 'fixture-two'
    } else {
        Assert-Fails { Assert-WindowsSecretStore }
    }

    $env:TRAFSYS_USERNAME = 'synthetic-user'; $env:TRAFSYS_PASSWORD = 'fixture-only-password'
    $env:LIVE_BLOB_WRITE_SAS = 'sig=fixture-only'
    $global:SparkFixtureRequests = @()
    $global:SparkFixturePublished = $null
    function Invoke-WebRequest {
        param([switch]$UseBasicParsing, $Uri, $Method, $ContentType, $Headers, $Body, $MaximumRedirection, $TimeoutSec)
        $global:SparkFixtureRequests += $Method
        Assert-Equal $MaximumRedirection 0
        if ($Method -eq 'Post') {
            Assert-Equal $Uri 'https://portal.trafnet.com/dataservice/trafsysdata.asmx'
            # Una hora completa, una puerta faltante y una hora completa con ceros
            $rows = @(
                @{ Site = '001'; Door = 'North'; Hour = 10; In = 12; Out = 3 },
                @{ Site = '001'; Door = 'South'; Hour = 10; In = 8; Out = 2 },
                @{ Site = '001'; Door = 'North'; Hour = 11; In = 6; Out = 2 },
                @{ Site = '001'; Door = 'North'; Hour = 12; In = 0; Out = 0 },
                @{ Site = '001'; Door = 'South'; Hour = 12; In = 0; Out = 0 },
                @{ Site = '001'; Door = 'Internal'; Hour = 10; In = 50; Out = 3 }
            )
            $xml = @(foreach ($r in $rows) {
                "<CustomerHourTraffic><StoreCode>$($r.Site)</StoreCode><Location>$($r.Door)</Location><HourEnding>$($r.Hour)</HourEnding><Ins>$($r.In)</Ins><Outs>$($r.Out)</Outs></CustomerHourTraffic>"
            }) -join ''
            return @{ Content = "<soap:Envelope xmlns:soap='http://schemas.xmlsoap.org/soap/envelope/'><soap:Body><GetCustomerDataDateStringResponse xmlns='http://www.trafnet.com/Services/DataService'><GetCustomerDataDateStringResult>$xml</GetCustomerDataDateStringResult></GetCustomerDataDateStringResponse></soap:Body></soap:Envelope>" }
        }
        Assert-Equal $Method 'Put'
        Assert-Equal $Uri 'https://synthetic-storage.example.invalid/reports/2026-01-15.json?sig=fixture-only'
        $global:SparkFixturePublished = [Text.Encoding]::UTF8.GetString($Body)
        return @{ StatusCode = 201 }
    }

    $traffic = Get-SparkTraffic $window
    Assert-Equal $traffic.Rows.Count 2
    Assert-Equal $traffic.IntervalMinutes 60
    Assert-Equal $traffic.Rows[0].entrants 20
    Assert-Equal $traffic.Rows[1].entrants 0
    $inventory = @(Get-TrafSysLocations (Get-TrafSysResponse -Day $window.Day -Username 'fixture' -Password 'fixture'))
    Assert-Equal $inventory.Count 3
    Assert-Equal $inventory[0].SiteCode '001'
    $tickets = @(
        @{ ScanTime = '2026-01-15 09:00:00'; ReportGroup = 'ADM-PAID'; AccessCodeName = 'ADMISSION ADULT'; Qty = 12 },
        @{ ScanTime = '2026-01-15 09:15:00'; ReportGroup = 'MEMBERSHIP'; Qty = 5 },
        @{ ScanTime = '2026-01-15 09:15:00'; ReportGroup = 'ADM-PAID'; Qty = 3 }
    )
    Assert-Fails { Assert-SparkTraffic @{ Rows = @(); IntervalMinutes = 60 } $window }
    Assert-SparkTraffic @{ Rows = @(); IntervalMinutes = 60 } (Get-ReportWindow -NowUtc (Utc '2026-07-08T15:19:00Z'))
    Assert-Fails { Assert-SparkTicketRows @(@{ ScanTime = '2026-01-15 09:00:00'; ReportGroup = 'ADM-PAID'; Qty = 1; ScannedNetCents = -1 }) $window }
    $report = New-SparkReport -Window $window -Tickets $tickets -Traffic $traffic -CollectedAtUtc (Utc '2026-01-15T19:07:00Z')
    Assert-Fails { New-SparkReport -Window $window -Tickets @(@{ ScanTime = '2026-01-15 12:00:00'; ReportGroup = 'ADM-PAID'; Qty = 1 }) -Traffic $traffic }
    Assert-Fails { New-SparkReport -Window $window -Tickets $tickets -Traffic @{ Rows = @(@{ time = '11:15'; entrants = 1; exits = 1 }); IntervalMinutes = 60 } }
    Assert-Equal ($global:SparkFixtureRequests -join ',') 'Post,Post'
    Publish-SparkReport $report
    Assert-Equal ($global:SparkFixtureRequests -join ',') 'Post,Post,Put'
    $parsed = $global:SparkFixturePublished | ConvertFrom-Json
    Assert-Equal $parsed.ticketRows.Count 3
    Assert-Equal $parsed.traffic.Count 2
    [System.IO.File]::WriteAllText($FixturePath, $global:SparkFixturePublished, [System.Text.UTF8Encoding]::new($false))

    # El diagnóstico funciona sin SQL ni almacenamiento, incluso si faltan datos
    $env:SPARK_SQL_SERVER = $null; $env:LIVE_BLOB_CONTAINER_URL = $null
    $before = $global:SparkFixtureRequests.Count
    Assert-Fails { & (Join-Path $PSScriptRoot 'check-spark-connections.ps1') -Source TrafSys -Date '2026-01-15' }
    Assert-Equal $global:SparkFixtureRequests.Count ($before + 1)
    Assert-Equal $global:SparkFixtureRequests[-1] 'Post'
    Assert-Fails { & (Join-Path $PSScriptRoot 'check-spark-connections.ps1') -Source All -Date '2026-01-15' }
    Assert-Equal $global:SparkFixtureRequests.Count ($before + 2)
    Assert-Equal $global:SparkFixtureRequests[-1] 'Post'
    Write-Output 'Verified independent connections, configuration, credential rotation guard, report composition and mocked upload'
} finally {
    Remove-Variable SparkFixtureRequests, SparkFixturePublished -Scope Global -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $directory -Recurse -Force
}
