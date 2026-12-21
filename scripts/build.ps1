# Production build of every package; pass -Docker to also build the container images.
param([switch]$Docker)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
function Invoke-Pnpm { corepack pnpm@9.15.9 @args; if ($LASTEXITCODE) { exit $LASTEXITCODE } }
Invoke-Pnpm -r --workspace-concurrency=1 build
if ($Docker) { docker compose --profile app build }
