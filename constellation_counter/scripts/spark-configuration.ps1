# Solo importo valores no secretos del JSON, las credenciales van aparte
function Import-SparkConfiguration([string]$ConfigPath) {
    if (-not $ConfigPath) { return }
    $config = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
    if ($null -eq $config -or $config -isnot [pscustomobject]) { throw 'Expected a configuration object' }
    $allowed = @(
        'SPARK_SQL_SERVER', 'SPARK_SQL_DATABASE', 'SPARK_SQL_SCHEMA', 'SPARK_SQL_VIEW',
        'SPARK_SQL_AUTH', 'SPARK_SQL_NET_COLUMN', 'SPARK_TRAFFIC_SOURCE', 'TRAFSYS_SITE_CODE', 'TRAFSYS_LOCATIONS',
        'TRAFSYS_OPENING_OCCUPANCY', 'SPARK_TRAFFIC_URL', 'LIVE_BLOB_CONTAINER_URL'
    )
    $values = @{}
    foreach ($property in $config.PSObject.Properties) {
        if ($property.Name -cnotin $allowed) { throw 'Unexpected or secret setting in the configuration file' }
        if ($property.Name -eq 'TRAFSYS_LOCATIONS') {
            if ($property.Value -isnot [array] -or $property.Value.Count -eq 0 -or
                @($property.Value | Where-Object { $_ -isnot [string] -or [string]::IsNullOrWhiteSpace($_) }).Count -gt 0) {
                throw 'Choose at least one entrance in the configuration array'
            }
            $values[$property.Name] = ConvertTo-Json -InputObject @($property.Value) -Compress
        } elseif ($null -eq $property.Value -and $property.Name -eq 'TRAFSYS_OPENING_OCCUPANCY') {
            $values[$property.Name] = $null
        } elseif ($property.Name -eq 'TRAFSYS_OPENING_OCCUPANCY' -and $property.Value -is [ValueType] -and
            [string]$property.Value -match '^\d+$') {
            $values[$property.Name] = [string]$property.Value
        } elseif ($property.Value -is [string]) {
            $values[$property.Name] = $property.Value
        } else { throw 'Invalid configuration value' }
    }
    foreach ($name in $values.Keys) {
        [Environment]::SetEnvironmentVariable($name, $values[$name], 'Process')
    }
}

function Assert-WindowsSecretStore {
    if ($env:OS -ne 'Windows_NT' -or [Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
        throw 'The encrypted credential files are Windows only; use an approved secret store on other systems'
    }
}

function Import-SparkSecrets([string]$Directory, [string]$Source) {
    # Si el equipo tiene otro almacén de secretos no necesita estos archivos
    if (-not $Directory) { return }
    if ($Source -eq 'Sql' -and $env:SPARK_SQL_AUTH -eq 'integrated') { return }
    if ($Source -eq 'Traffic' -and $env:SPARK_TRAFFIC_SOURCE -ne 'trafsys') { return }
    Assert-WindowsSecretStore
    switch ($Source) {
        'Sql' { $file = 'sql.clixml' }
        'Traffic' { $file = 'trafsys.clixml' }
        'StorageWrite' { $file = 'storage-write.clixml' }
        default { throw 'Unknown secret source' }
    }
    $credential = Import-Clixml -LiteralPath (Join-Path $Directory $file)
    if ($credential -isnot [System.Management.Automation.PSCredential] -or
        [string]::IsNullOrWhiteSpace($credential.UserName) -or $credential.Password.Length -eq 0) {
        throw 'Invalid encrypted credential file'
    }
    $password = $credential.GetNetworkCredential().Password
    switch ($Source) {
        'Sql' {
            $env:SPARK_SQL_USER = $credential.UserName
            $env:SPARK_SQL_PASSWORD = $password
        }
        'Traffic' {
            $env:TRAFSYS_USERNAME = $credential.UserName
            $env:TRAFSYS_PASSWORD = $password
        }
        'StorageWrite' { $env:LIVE_BLOB_WRITE_SAS = $password }
    }
}

function Save-SparkCredential([string]$Directory, [string]$Name, [System.Management.Automation.PSCredential]$Credential) {
    Assert-WindowsSecretStore
    if ($Name -cnotin @('sql.clixml', 'trafsys.clixml', 'storage-write.clixml') -or
        $null -eq $Credential -or $Credential.Password.Length -eq 0) { throw 'Choose a valid credential' }
    # Uso una carpeta privada que IT ya preparó, no creo permisos por mi cuenta
    if (-not (Test-Path -LiteralPath $Directory -PathType Container)) { throw 'Prepare a private credential directory first' }
    $path = Join-Path $Directory $Name
    $temporary = Join-Path $Directory ('.credential-' + [Guid]::NewGuid().ToString('N') + '.clixml')
    try {
        $Credential | Export-Clixml -LiteralPath $temporary
        if ([System.IO.File]::Exists($path)) {
            # Windows PowerShell necesita una ruta real para el respaldo temporal
            $backup = $temporary + '.backup.clixml'
            [System.IO.File]::Replace($temporary, $path, $backup)
            Remove-Item -LiteralPath $backup -Force
        } else { [System.IO.File]::Move($temporary, $path) }
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
    }
}
