$ErrorActionPreference = 'Stop'
$clinicOsPreviousDemoPassword = $env:CLINICOS_DEMO_PASSWORD
$clinicOsDemoPassword = Read-Host 'Choose a demo password for the sample accounts (12+ characters)' -AsSecureString
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
  $env:CLINICOS_DEMO_PASSWORD = [pscredential]::new('ClinicOSDemo', $clinicOsDemoPassword).GetNetworkCredential().Password
  pnpm clinicos:demo
  if ($LASTEXITCODE -ne 0) { throw 'The ClinicOS demo could not start.' }
} finally {
  $env:CLINICOS_DEMO_PASSWORD = $clinicOsPreviousDemoPassword
  $clinicOsDemoPassword.Dispose()
  Pop-Location
}
