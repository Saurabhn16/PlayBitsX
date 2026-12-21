# BitLobby

A real-time multi-game platform: accounts, friends, presence, notifications,
invitations, rooms, matchmaking, chat, leaderboards and match history — with
games plugged in as isolated modules. The first game is **Bingo** (2–5 players).

## Quick start (Windows / PowerShell)

Requirements: Node 20.11+ (22 recommended), Docker Desktop. pnpm is run through
corepack, so no global install is needed.

```powershell
./scripts/setup.ps1   # .env, dependencies, Postgres container, migrations, demo data
./scripts/dev.ps1     # API http://localhost:4000, web http://localhost:5173
```

Sign in as `alice`, `bob` or `carol` (password `password123`). Alice hosts the
public room `BINGO1`; open a second browser profile as bob to play.

Other ports: set `POSTGRES_PORT` / `DATABASE_URL` in `.env` (e.g. 5434) if 5432 is taken.

## Commands

| Task | Command |
|---|---|
| Typecheck + unit + architecture + integration tests | `./scripts/test.ps1` |
| Production build (`-Docker` for images) | `./scripts/build.ps1` |
| Full stack in containers (http://localhost:8080) | `docker compose --profile app up --build` |
| Wipe + reseed the dev database (asks first) | `./scripts/reset-database.ps1` |

With pnpm on PATH the root scripts work too: `pnpm dev`, `pnpm test`,
`pnpm test:integration`, `pnpm build`, `pnpm db:migrate`, `pnpm db:seed`.

Integration tests need `TEST_DATABASE_URL` (its database name must contain
`test`); they apply migrations to it and truncate tables between tests.

## Troubleshooting

| Symptom | Fix |
|---|---|
| API logs `waiting for database at localhost:<port> - is Docker running?`, then `Cannot reach PostgreSQL`; login fails with "Can't reach the game server" | Docker Desktop is not running (common after a reboot). Start it, or just run `./scripts/dev.ps1`, which starts Docker and the database for you. |
| `scripts/*.ps1` will not run ("running scripts is disabled") | `powershell -ExecutionPolicy Bypass -File scripts/dev.ps1` |
| Port 5432 already in use | Set `POSTGRES_PORT` and the port in `DATABASE_URL` in `.env` (e.g. 5434). |

## Layout

```
packages/game-sdk     game engine contract + registry
packages/contracts    API/socket contract (platform + per-game)
apps/api              Express + Socket.IO + Prisma
apps/web              React + Vite + Tailwind
infra/nginx           production reverse proxy for the web image
docs/                 architecture and implementation notes
```

Read [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) for
the platform/game boundary, the session runtime and how to add a game.
