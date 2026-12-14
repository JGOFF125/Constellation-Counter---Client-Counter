param(
    [string]$Date,
    [string]$ConfigPath,
    [string]$SecretDirectory,
    [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
. (Join-Path $PSScriptRoot 'spark-collector.ps1')
. (Join-Path $PSScriptRoot 'spark-configuration.ps1')

$stage = 'collector configuration'
try {
    Import-SparkConfiguration $ConfigPath
    $window = Get-ReportWindow -Date $Date
    if (-not $window.HasIntervals) { Write-Output 'No completed reporting intervals yet'; return }

    # No publico nada hasta que las dos fuentes esten listas
    $stage = 'SQL Server'
    Import-SparkSecrets $SecretDirectory 'Sql'
    $tickets = @(Get-SparkTicketRows $window)
    $stage = 'Traf-Sys feed'
    Import-SparkSecrets $SecretDirectory 'Traffic'
    $traffic = Get-SparkTraffic $window
    $stage = 'report validation'
    $report = New-SparkReport -Window $window -Tickets $tickets -Traffic $traffic

    if ($ValidateOnly) {
        Write-Output "Validated report for $($window.Date): $($traffic.Rows.Count) attendance intervals and $($tickets.Count) ticket rows; nothing uploaded"
        return
    }
    $stage = 'Azure Blob upload'
    Import-SparkSecrets $SecretDirectory 'StorageWrite'
    Publish-SparkReport $report
    Write-Output "Published report for $($window.Date) with $($traffic.Rows.Count) attendance intervals and $($tickets.Count) ticket rows"
} catch {
    $kind = $_.Exception.GetType().Name
    throw "Live report failed during ${stage} (${kind})"
}
