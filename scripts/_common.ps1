# Shared helpers for scripts/*.ps1 (dot-source it: . "$PSScriptRoot/_common.ps1").
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

# pnpm through corepack, so no global pnpm install is needed. Stops on failure.
function Invoke-Pnpm {
  corepack pnpm@9.15.9 @args
  if ($LASTEXITCODE) { exit $LASTEXITCODE }
}

function Test-DockerEngine {
  cmd /c "docker info >nul 2>&1"
  return ($LASTEXITCODE -eq 0)
}

# Starts Docker Desktop if it is not running, then the Postgres container,
# and waits until the database is healthy.
function Start-Database {
  if (-not (Test-DockerEngine)) {
    $desktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (-not (Test-Path $desktop)) {
      Write-Host 'Docker is not running and Docker Desktop was not found. Start Docker, then run this script again.' -ForegroundColor Red
      exit 1
    }
    Write-Host 'Docker is not running - starting Docker Desktop...'
    Start-Process $desktop
    $deadline = (Get-Date).AddMinutes(3)
    while (-not (Test-DockerEngine)) {
      if ((Get-Date) -gt $deadline) {
        Write-Host 'Docker did not start within 3 minutes. Open Docker Desktop, wait for "Engine running", then retry.' -ForegroundColor Red
        exit 1
      }
      Start-Sleep -Seconds 3
    }
  }
  docker compose up -d --wait postgres livekit
  if ($LASTEXITCODE) {
    Write-Host 'Could not start the Postgres or LiveKit container (see the output above).' -ForegroundColor Red
    exit $LASTEXITCODE
  }
}
