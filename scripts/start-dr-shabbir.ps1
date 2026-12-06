param(
    [switch]$ShowSetupCode,
    [ValidateRange(1024, 65535)][int]$Port = 3035
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$storage = Join-Path $env:LOCALAPPDATA 'Evolix\DrShabbir'
$setupFile = Join-Path $storage 'setup.dpapi'
New-Item -ItemType Directory -Path $storage -Force | Out-Null

if (-not (Test-Path -LiteralPath $setupFile)) {
    $bytes = New-Object byte[] 24
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
    $secret = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
    $encrypted = ConvertFrom-SecureString (ConvertTo-SecureString $secret -AsPlainText -Force)
    try {
        New-Item -ItemType File -Path $setupFile -Value $encrypted -ErrorAction Stop | Out-Null
    } catch {
        if (-not (Test-Path -LiteralPath $setupFile)) { throw }
    }
}

$secureCode = Get-Content -LiteralPath $setupFile -Raw | ConvertTo-SecureString
$code = [System.Net.NetworkCredential]::new('', $secureCode).Password
if ($ShowSetupCode) {
    Write-Output $code
    return
}

$env:SETUP_TOKEN = $code
$env:CLINIC_PROFILE = 'dr-shabbir'
$env:LAN_PREVIEW_ONLY = '1'
$env:HOST = '0.0.0.0'
$env:PORT = [string]$Port
$env:DATABASE_PATH = Join-Path $storage 'clinic.sqlite'
$env:BACKUP_DIRECTORY = Join-Path $storage 'backups'
Push-Location -LiteralPath $project
try {
    node server/index.js
    if ($LASTEXITCODE -ne 0) { throw "Evolix exited with code $LASTEXITCODE." }
} finally {
    Pop-Location
}
