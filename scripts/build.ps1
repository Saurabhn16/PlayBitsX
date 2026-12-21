# Production build of every package; pass -Docker to also build the container images.
param([switch]$Docker)
. "$PSScriptRoot/_common.ps1"
Invoke-Pnpm -r --workspace-concurrency=1 build
if ($Docker) { docker compose --profile app build }
