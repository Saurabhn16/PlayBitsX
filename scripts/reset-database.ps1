# DESTRUCTIVE: drops every table in the development database, re-applies
# migrations and re-seeds. Asks for confirmation unless -Force is given.
param([switch]$Force)
. "$PSScriptRoot/_common.ps1"
if (-not $Force) {
  $answer = Read-Host 'This deletes ALL data in the development database. Type "reset" to continue'
  if ($answer -ne 'reset') { Write-Host 'Cancelled.'; exit 1 }
}
Start-Database
Invoke-Pnpm --filter @bitlobby/api db:reset
Invoke-Pnpm --filter @bitlobby/api db:seed
