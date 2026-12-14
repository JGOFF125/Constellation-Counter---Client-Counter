function Read-TrafSysRows {
    param([Parameter(Mandatory = $true)][string]$Content)
    # Leo el XML sin permitir referencias externas
    $settings = [System.Xml.XmlReaderSettings]::new()
    $settings.DtdProcessing = [System.Xml.DtdProcessing]::Prohibit
    $settings.XmlResolver = $null
    $settings.MaxCharactersInDocument = 2000000
    $reader = [System.Xml.XmlReader]::Create([System.IO.StringReader]::new($Content), $settings)
    try {
        $xml = [System.Xml.XmlDocument]::new()
        $xml.XmlResolver = $null
        $xml.Load($reader)
    } finally { $reader.Dispose() }

    $ns = [System.Xml.XmlNamespaceManager]::new($xml.NameTable)
    $ns.AddNamespace('soap', 'http://schemas.xmlsoap.org/soap/envelope/')
    $ns.AddNamespace('traf', 'http://www.trafnet.com/Services/DataService')
    $result = $xml.SelectSingleNode('/soap:Envelope/soap:Body/traf:GetCustomerDataDateStringResponse/traf:GetCustomerDataDateStringResult', $ns)
    if ($null -eq $result) { throw 'Unexpected Traf-Sys response' }

    $result.SelectNodes('traf:CustomerHourTraffic', $ns)
}

function Get-TrafSysField($Row, [string]$Name) {
    $ns = [System.Xml.XmlNamespaceManager]::new($Row.OwnerDocument.NameTable)
    $ns.AddNamespace('traf', 'http://www.trafnet.com/Services/DataService')
    $field = $Row.SelectSingleNode('traf:' + $Name, $ns)
    if ($null -eq $field) { throw 'Missing Traf-Sys response field' }
    $field.InnerText
}

function Get-TrafSysLocations([string]$Content) {
    # Muestro solamente los nombres de las puertas para la configuracion de IT
    $locations = @(foreach ($row in (Read-TrafSysRows -Content $Content)) {
        [pscustomobject]@{ SiteCode = (Get-TrafSysField $row 'StoreCode'); Location = (Get-TrafSysField $row 'Location') }
    })
    $locations | Sort-Object SiteCode, Location -CaseSensitive -Unique
}

function ConvertFrom-TrafSysTraffic {
    param(
        [Parameter(Mandatory = $true)][string]$Content,
        [Parameter(Mandatory = $true)][datetime]$Day,
        [Parameter(Mandatory = $true)][datetime]$Cutoff,
        [Parameter(Mandatory = $true)][string]$SiteCode,
        [Parameter(Mandatory = $true)][string[]]$Locations
    )

    $selected = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($location in $Locations) {
        if ([string]::IsNullOrWhiteSpace($location) -or -not $selected.Add($location)) {
            throw 'Choose distinct Traf-Sys entrance locations'
        }
    }
    if ($selected.Count -eq 0) { throw 'Choose at least one Traf-Sys entrance location' }

    $rows = @(Read-TrafSysRows -Content $Content)
    $byHour = @{}
    $matchedSite = $false
    foreach ($row in $rows) {
        $site = Get-TrafSysField $row 'StoreCode'
        $location = Get-TrafSysField $row 'Location'
        if ($site -cne $SiteCode) { continue }
        $matchedSite = $true
        if (-not $selected.Contains($location)) { continue }
        $hourValue = Get-TrafSysField $row 'HourEnding'
        $ins = Get-TrafSysField $row 'Ins'
        $outs = Get-TrafSysField $row 'Outs'
        if ($hourValue -cnotmatch '^(?:[0-9]|1[0-9]|2[0-3])$' -or
            $ins -cnotmatch '^\d+$' -or $outs -cnotmatch '^\d+$') {
            throw 'Invalid Traf-Sys reading'
        }

        # HourEnding a las 10 significa que la lectura empezó a las 9
        $hour = [int]$hourValue
        if ($hour -lt 10 -or $hour -gt 16 -or $Day.AddHours($hour) -gt $Cutoff) { continue }
        if (-not $byHour.ContainsKey($hour)) {
            $byHour[$hour] = [System.Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
        }
        if ($byHour[$hour].ContainsKey($location)) { throw 'Duplicate Traf-Sys location and hour' }
        $byHour[$hour].Add($location, @{ entrants = [long]$ins; exits = [long]$outs })
    }
    if ($rows.Count -gt 0 -and -not $matchedSite) { throw 'Configured Traf-Sys site not present in the response' }

    $complete = 0
    foreach ($hour in ($byHour.Keys | Sort-Object)) {
        # Solo sumo una hora si respondieron todas las puertas seleccionadas
        $observed = $byHour[$hour]
        if ($observed.Count -ne $selected.Count) { continue }
        $complete++
        $entrants = [decimal]0
        $exits = [decimal]0
        foreach ($reading in $observed.Values) {
            $entrants += $reading.entrants
            $exits += $reading.exits
        }
        if ($entrants -gt 9007199254740991 -or $exits -gt 9007199254740991) { throw 'Traf-Sys counts exceed the supported range' }
        @{
            time = $Day.AddHours($hour - 1).ToString('HH:mm', [Globalization.CultureInfo]::InvariantCulture)
            entrants = [long]$entrants
            exits = [long]$exits
        }
    }
    # Espero un ciclo despues de las 10 antes de rechazar una respuesta vacia
    if ($complete -eq 0 -and $Cutoff -ge $Day.AddHours(10).AddMinutes(15)) {
        throw 'No complete Traf-Sys hours for the selected entrances'
    }
}

function Get-TrafSysResponse {
    param(
        [Parameter(Mandatory = $true)][datetime]$Day,
        [Parameter(Mandatory = $true)][string]$Username,
        [Parameter(Mandatory = $true)][string]$Password
    )

    # Mantengo las credenciales en el servidor y las envío solo al servicio HTTPS de Traf-Sys
    $service = 'https://portal.trafnet.com/dataservice/trafsysdata.asmx'
    $action = 'http://www.trafnet.com/Services/DataService/GetCustomerDataDateString'
    $dateText = $Day.ToString('yyyyMMdd', [Globalization.CultureInfo]::InvariantCulture)
    $safeUser = [System.Security.SecurityElement]::Escape($Username)
    $safePassword = [System.Security.SecurityElement]::Escape($Password)
    $body = @"
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetCustomerDataDateString xmlns="http://www.trafnet.com/Services/DataService">
      <DateDataString>$dateText</DateDataString>
      <UserName>$safeUser</UserName>
      <Password>$safePassword</Password>
    </GetCustomerDataDateString>
  </soap:Body>
</soap:Envelope>
"@
    $response = Invoke-WebRequest -UseBasicParsing -Uri $service -Method Post -ContentType 'text/xml; charset=utf-8' `
        -Headers @{ SOAPAction = ('"' + $action + '"') } -Body ([Text.Encoding]::UTF8.GetBytes($body)) `
        -MaximumRedirection 0 -TimeoutSec 30
    $response.Content
}

function Get-TrafSysTraffic {
    param(
        [Parameter(Mandatory = $true)][datetime]$Day,
        [Parameter(Mandatory = $true)][datetime]$Cutoff,
        [Parameter(Mandatory = $true)][string]$SiteCode,
        [Parameter(Mandatory = $true)][string[]]$Locations,
        [Parameter(Mandatory = $true)][string]$Username,
        [Parameter(Mandatory = $true)][string]$Password
    )
    $content = Get-TrafSysResponse -Day $Day -Username $Username -Password $Password
    ConvertFrom-TrafSysTraffic -Content $content -Day $Day -Cutoff $Cutoff -SiteCode $SiteCode -Locations $Locations
}
