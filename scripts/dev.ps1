# API on :4000 and web on :5173 (Vite proxies /api and /socket.io).
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
function Invoke-Pnpm { corepack pnpm@9.15.9 @args; if ($LASTEXITCODE) { exit $LASTEXITCODE } }
docker compose up -d --wait postgres
Invoke-Pnpm --parallel --filter @bitlobby/api --filter @bitlobby/web dev
