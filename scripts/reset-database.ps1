# DESTRUCTIVE: drops every table in the development database, re-applies
# migrations and re-seeds. Asks for confirmation unless -Force is given.
param([switch]$Force)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
function Invoke-Pnpm { corepack pnpm@9.15.9 @args; if ($LASTEXITCODE) { exit $LASTEXITCODE } }
if (-not $Force) {
  $answer = Read-Host 'This deletes ALL data in the development database. Type "reset" to continue'
  if ($answer -ne 'reset') { Write-Host 'Cancelled.'; exit 1 }
}
Invoke-Pnpm --filter @bitlobby/api db:reset
Invoke-Pnpm --filter @bitlobby/api db:seed
