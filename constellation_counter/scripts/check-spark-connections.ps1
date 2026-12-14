param(
    [ValidateSet('TrafSys', 'Sql', 'All', 'Locations')][string]$Source = 'All',
    [string]$Date,
    [string]$ConfigPath,
    [string]$SecretDirectory
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
. (Join-Path $PSScriptRoot 'spark-collector.ps1')
. (Join-Path $PSScriptRoot 'spark-configuration.ps1')

try {
    Import-SparkConfiguration $ConfigPath
    $window = Get-ReportWindow -Date $Date -PreviousDay
    if (-not $window.HasIntervals) { throw 'No completed reporting intervals' }
} catch { throw 'Check the report date and non-secret collector configuration.' }

# Consulto las fuentes por separado sin escribir nada en Azure
if ($Source -eq 'Locations') {
    try {
        $env:SPARK_TRAFFIC_SOURCE = 'trafsys'
        Import-SparkSecrets $SecretDirectory 'Traffic'
        $content = Get-TrafSysResponse -Day $window.Day -Username (Require-Setting 'TRAFSYS_USERNAME') -Password (Require-Setting 'TRAFSYS_PASSWORD')
        $locations = @(Get-TrafSysLocations -Content $content)
        if ($locations.Count -eq 0) { Write-Warning "No locations returned for $($window.Date). Try a known open day." }
        else { $locations | Format-Table SiteCode, Location -AutoSize }
    } catch { throw 'Traf-Sys location lookup failed. Check credentials, network access and date.' }
    return
}

$checks = if ($Source -eq 'All') { @('TrafSys', 'Sql') } else { @($Source) }
$failed = $false
foreach ($check in $checks) {
    try {
        if ($check -eq 'TrafSys') {
            Import-SparkSecrets $SecretDirectory 'Traffic'
            if ($env:SPARK_TRAFFIC_SOURCE -ne 'trafsys') { throw 'Set SPARK_TRAFFIC_SOURCE to trafsys first' }
            $traffic = Get-SparkTraffic $window
            Assert-SparkTraffic $traffic $window
            $count = $traffic.Rows.Count
            $expected = [int][Math]::Floor(($window.Cutoff - $window.From).TotalMinutes / $traffic.IntervalMinutes)
            if ($count -eq 0) { throw 'No complete selected entrance readings' }
            Write-Output "Traf-Sys OK: $count/$expected completed $($traffic.IntervalMinutes)-minute intervals for $($window.Date)"
            if ($count -lt $expected) {
                $available = @($traffic.Rows | ForEach-Object { $_.time })
                $missing = @(for ($i = 0; $i -lt $expected; $i++) {
                    $time = $window.From.AddMinutes($i * $traffic.IntervalMinutes).ToString('HH:mm', [Globalization.CultureInfo]::InvariantCulture)
                    if ($time -notin $available) { $time }
                })
                Write-Warning ("Check selected doors for missing Calgary intervals starting at " + ($missing -join ', '))
                $failed = $true
            }
        } else {
            Import-SparkSecrets $SecretDirectory 'Sql'
            $tickets = @(Get-SparkTicketRows $window)
            if ($tickets.Count -eq 0) { throw 'No ticket rows returned' }
            Write-Output "SQL Server OK: $($tickets.Count) valid ticket rows for $($window.Date)"
        }
    } catch {
        # No muestro excepciones de conexiones porque pueden contener secretos
        Write-Warning "$check check failed or no usable readings were found. Check the selected date, credentials, connectivity and source configuration."
        $failed = $true
    }
}
if ($failed) { throw 'One or more connection checks need attention; nothing was uploaded.' }
Write-Output 'Requested connection checks passed; nothing was uploaded.'
