# Typecheck, unit + architecture tests, then integration tests against TEST_DATABASE_URL.
# The integration suite refuses any database URL that does not contain "test".
. "$PSScriptRoot/_common.ps1"
Start-Database
Invoke-Pnpm -r typecheck
Invoke-Pnpm -r test
Invoke-Pnpm --filter @bitlobby/api test:integration
