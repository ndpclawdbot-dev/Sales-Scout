# Sales Scout local dev launcher
# Usage: .\dev.ps1
#
# Prerequisites:
#   1. pnpm install (from project root)
#   2. artifacts/api-server/.env must exist with DATABASE_URL and PORT=3001
#   3. lib/db/.env must exist with DATABASE_URL (first-time schema push only)
#   4. First run: cd lib/db && pnpm push-force

param(
    [int]$ApiPort = 3001,
    [int]$AppPort = 5173
)

$ApiDir = Join-Path $PSScriptRoot "artifacts\api-server"
$AppDir = Join-Path $PSScriptRoot "artifacts\sales-app"
$ApiEnv = Join-Path $ApiDir ".env"

# Warn if .env is missing
if (-not (Test-Path $ApiEnv)) {
    Write-Host "WARNING: $ApiEnv not found." -ForegroundColor Yellow
    Write-Host "  Copy artifacts/api-server/.env.example -> artifacts/api-server/.env" -ForegroundColor Yellow
    Write-Host "  and set DATABASE_URL before starting." -ForegroundColor Yellow
    Write-Host ""
}

Write-Host "Opening API server window (port $ApiPort)..." -ForegroundColor Cyan
Start-Process cmd -ArgumentList "/k", "title Sales Scout - API && cd /d `"$ApiDir`" && pnpm run dev"

Start-Sleep -Seconds 1

Write-Host "Opening frontend window  (port $AppPort)..." -ForegroundColor Cyan
Start-Process cmd -ArgumentList "/k", "title Sales Scout - Frontend && cd /d `"$AppDir`" && set PORT=$AppPort && pnpm run dev"

Write-Host ""
Write-Host "Both servers are starting in separate windows." -ForegroundColor Green
Write-Host ""
Write-Host "  Frontend : http://localhost:$AppPort" -ForegroundColor Green
Write-Host "  API      : http://localhost:$ApiPort/api/healthz" -ForegroundColor Green
Write-Host ""
Write-Host "Close those windows (or Ctrl+C inside each) to stop the servers." -ForegroundColor Yellow
