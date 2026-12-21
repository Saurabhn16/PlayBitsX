# One-time local setup: dependencies, .env, Postgres, migrations, demo data.
. "$PSScriptRoot/_common.ps1"

if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
  $bytes = New-Object byte[] 48
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $secret = [Convert]::ToBase64String($bytes)
  $lines = (Get-Content .env) -replace '^JWT_ACCESS_SECRET=.*', "JWT_ACCESS_SECRET=$secret"
  [IO.File]::WriteAllLines((Join-Path $PWD '.env'), [string[]]$lines) # UTF-8 without BOM
  Write-Host 'Created .env with a fresh JWT secret.'
}

Invoke-Pnpm install

Start-Database

Invoke-Pnpm --filter @bitlobby/api db:generate
Invoke-Pnpm --filter @bitlobby/api db:deploy
Invoke-Pnpm --filter @bitlobby/api db:seed
Write-Host 'Ready. Run scripts/dev.ps1 and open http://localhost:5173 (alice / password123).'
