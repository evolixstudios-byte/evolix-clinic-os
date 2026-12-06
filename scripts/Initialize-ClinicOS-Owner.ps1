[CmdletBinding()]
param([string]$Email, [string]$Name)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
if (-not $Email) { $Email = Read-Host 'Platform owner email' }
if (-not $Name) { $Name = Read-Host 'Platform owner name' }
$credential = Read-Host 'Create a new password of at least 16 characters' -AsSecureString
if ($credential.Length -lt 16) { throw 'The password must have at least 16 characters.' }

Push-Location -LiteralPath $project
try {
    $env:CLINICOS_BOOTSTRAP_EMAIL = $Email
    $env:CLINICOS_BOOTSTRAP_NAME = $Name
    $env:CLINICOS_BOOTSTRAP_PASSWORD = [pscredential]::new($Email, $credential).GetNetworkCredential().Password
    pnpm clinicos:admin
    if ($LASTEXITCODE -ne 0) { throw 'The platform owner was not created.' }
} finally {
    Remove-Item Env:\CLINICOS_BOOTSTRAP_EMAIL,Env:\CLINICOS_BOOTSTRAP_NAME,Env:\CLINICOS_BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue
    $credential.Dispose()
    Pop-Location
}
