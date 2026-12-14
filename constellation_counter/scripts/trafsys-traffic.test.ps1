$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'trafsys-traffic.ps1')

function Assert-Equal($Actual, $Expected) {
    if ($Actual -cne $Expected) { throw "Expected $Expected but got $Actual" }
}

function Make-Row($Site, $Location, $Hour, $In, $Out) {
    "<CustomerHourTraffic><StoreCode>$Site</StoreCode><Location>$Location</Location><HourEnding>$Hour</HourEnding><Ins>$In</Ins><Outs>$Out</Outs></CustomerHourTraffic>"
}

function Make-Response($Rows) {
    "<soap:Envelope xmlns:soap='http://schemas.xmlsoap.org/soap/envelope/'><soap:Body><GetCustomerDataDateStringResponse xmlns='http://www.trafnet.com/Services/DataService'><GetCustomerDataDateStringResult>$($Rows -join '')</GetCustomerDataDateStringResult></GetCustomerDataDateStringResponse></soap:Body></soap:Envelope>"
}

$day = [datetime]'2026-12-12'
$cutoff = $day.AddHours(12)
$locations = @('North', 'South')
$rows = @(
    (Make-Row 'DEMO' 'North' 9 15 3),
    (Make-Row 'DEMO' 'North' 10 12 3),
    (Make-Row 'DEMO' 'South' 10 8 2),
    (Make-Row 'OTHER' 'North' 10 99 0),
    (Make-Row 'DEMO' 'Internal' 10 55 1),
    (Make-Row 'DEMO' 'North' 11 6 3),
    (Make-Row 'DEMO' 'North' 12 0 0),
    (Make-Row 'DEMO' 'South' 12 0 0),
    (Make-Row 'DEMO' 'North' 13 1 0),
    (Make-Row 'DEMO' 'South' 13 1 0)
)
$content = Make-Response $rows
$traffic = @(ConvertFrom-TrafSysTraffic -Content $content -Day $day -Cutoff $cutoff -SiteCode 'DEMO' -Locations $locations)
Assert-Equal $traffic.Count 2
Assert-Equal $traffic[0].time '09:00'
Assert-Equal $traffic[0].entrants 20
Assert-Equal $traffic[0].exits 5
Assert-Equal $traffic[1].time '11:00'
Assert-Equal $traffic[1].entrants 0
Assert-Equal $traffic[1].exits 0

$failed = $false
try {
    $null = ConvertFrom-TrafSysTraffic -Content (Make-Response ($rows + (Make-Row 'DEMO' 'North' 10 1 1))) -Day $day -Cutoff $cutoff -SiteCode 'DEMO' -Locations $locations
} catch { $failed = $true }
Assert-Equal $failed $true

$failed = $false
try {
    $null = ConvertFrom-TrafSysTraffic -Content '<!DOCTYPE a SYSTEM "https://example.org/forbidden"><a/>' -Day $day -Cutoff $cutoff -SiteCode 'DEMO' -Locations $locations
} catch { $failed = $true }
Assert-Equal $failed $true

# Pruebo el cuerpo SOAP con credenciales ficticias y sin hacer consultas externas
function Invoke-WebRequest {
    param([switch]$UseBasicParsing, $Uri, $Method, $ContentType, $Headers, $Body, $MaximumRedirection, $TimeoutSec)
    Assert-Equal $Uri 'https://portal.trafnet.com/dataservice/trafsysdata.asmx'
    Assert-Equal $Method 'Post'
    Assert-Equal $MaximumRedirection 0
    Assert-Equal $Headers.SOAPAction '"http://www.trafnet.com/Services/DataService/GetCustomerDataDateString"'
    [xml]$request = [Text.Encoding]::UTF8.GetString($Body)
    $method = $request.Envelope.Body.GetCustomerDataDateString
    Assert-Equal $method.DateDataString '20261212'
    Assert-Equal $method.UserName 'synthetic@example.com'
    Assert-Equal $method.Password 'test<&"'
    @{ Content = $content }
}

$traffic = @(Get-TrafSysTraffic -Day $day -Cutoff $cutoff -SiteCode 'DEMO' -Locations $locations -Username 'synthetic@example.com' -Password 'test<&"')
Assert-Equal $traffic.Count 2
Assert-Equal $traffic[0].entrants 20
Write-Output 'Verified SOAP mapping, selected locations, completed hours, missing readings and credentials escaping'

# Antes de las 10 pueden llegar boletos sin un conteo completo
$empty = Make-Response @()
$early = @(ConvertFrom-TrafSysTraffic -Content $empty -Day $day -Cutoff $day.AddMinutes(585) -SiteCode 'DEMO' -Locations $locations)
Assert-Equal $early.Count 0
$closing = Make-Response @((Make-Row 'DEMO' 'North' 16 0 0), (Make-Row 'DEMO' 'North' 17 1 3))
$final = @(ConvertFrom-TrafSysTraffic -Content $closing -Day $day -Cutoff $day.AddHours(16) -SiteCode 'DEMO' -Locations @('North'))
Assert-Equal $final.Count 1
Assert-Equal $final[0].time '15:00'
Assert-Equal $final[0].entrants 0
foreach ($invalid in @(
    $empty,
    (Make-Response @((Make-Row 'DEMO' 'North' 10 1 3))),
    (Make-Response @((Make-Row 'OTHER' 'North' 10 1 3))),
    (Make-Response @((Make-Row 'DEMO' 'North' 10 -1 3)))
)) {
    $failed = $false
    try {
        $null = ConvertFrom-TrafSysTraffic -Content $invalid -Day $day -Cutoff $day.AddMinutes(615) -SiteCode 'DEMO' -Locations $locations
    } catch { $failed = $true }
    Assert-Equal $failed $true
}
Write-Output 'Verified early ticket window, empty responses, missing entrances, invalid counts and closing hour'
