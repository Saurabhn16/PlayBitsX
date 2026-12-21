# Typecheck, unit + architecture tests, then integration tests against TEST_DATABASE_URL.
# The integration suite refuses any database URL that does not contain "test".
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
function Invoke-Pnpm { corepack pnpm@9.15.9 @args; if ($LASTEXITCODE) { exit $LASTEXITCODE } }
docker compose up -d --wait postgres
Invoke-Pnpm -r typecheck
Invoke-Pnpm -r test
Invoke-Pnpm --filter @bitlobby/api test:integration
