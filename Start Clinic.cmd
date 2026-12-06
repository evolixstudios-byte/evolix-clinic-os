@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 or newer, then open this launcher again.
  pause
  exit /b 1
)
where pnpm >nul 2>nul
if errorlevel 1 (
  echo Install pnpm 10, then open this launcher again.
  pause
  exit /b 1
)
if not exist .env.clinicos (
  echo Configure .env.clinicos and initialize ClinicOS using the README first.
  pause
  exit /b 1
)
if not exist node_modules (
  call pnpm install --frozen-lockfile
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo Open http://127.0.0.1:3040 in your browser.
echo Keep this window open while using the clinic.
call pnpm clinicos:dev
pause
