param(
    [Parameter(Mandatory = $true)][ValidateSet('TrafSys', 'Sql', 'StorageWrite')][string]$Source,
    [Parameter(Mandatory = $true)][string]$SecretDirectory
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'spark-configuration.ps1')
try {
    Assert-WindowsSecretStore
    switch ($Source) {
        'TrafSys' { $name = 'trafsys.clixml'; $credential = Get-Credential -Message 'Traf-Sys service account' }
        'Sql' { $name = 'sql.clixml'; $credential = Get-Credential -Message 'SQL read-only account' }
        'StorageWrite' {
            $name = 'storage-write.clixml'
            $token = Read-Host 'Azure Storage write SAS' -AsSecureString
            $credential = [System.Management.Automation.PSCredential]::new('storage', $token)
        }
    }
    Save-SparkCredential $SecretDirectory $name $credential
    Write-Output "Saved encrypted $Source credentials for the current Windows account. Run the connection check next."
} catch {
    throw 'Could not save credentials. Check the Windows account and private credential directory.'
}
