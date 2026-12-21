# API on :4000 and web on :5173 (Vite proxies /api and /socket.io).
. "$PSScriptRoot/_common.ps1"
Start-Database
Invoke-Pnpm --parallel --filter @bitlobby/api --filter @bitlobby/web dev
