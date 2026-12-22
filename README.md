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

### Voice and video calls

Call friends from the Friends page, or use the optional call of a game room (up
to 16 people). A call runs on its own: it continues between games and ends when
the last person leaves. Media runs through [LiveKit](https://livekit.io); the API
only issues short-lived join tokens to people allowed in the call.

- **Local:** `scripts/dev.ps1` starts the `livekit` container (dev mode) next to
  Postgres, and `.env.example` already points at it. To test from a phone on
  your network, set `LIVEKIT_NODE_IP` to your LAN IP and `LIVEKIT_URL` to
  `ws://<LAN IP>:7880`. Browsers allow the camera and microphone only on
  `localhost` or HTTPS.
- **Production:** use LiveKit Cloud or your own server over `wss://`. Set
  `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` on the API only.
  The secret never reaches the browser.
- Calls are switched off (no "Join call" button) unless the URL, key and secret are all set.

| Variable | Purpose |
|---|---|
| `LIVEKIT_URL` | LiveKit URL browsers connect to (`ws://localhost:7880`, `wss://…`) |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Credentials for signing tokens and room admin (API only) |
| `LIVEKIT_API_URL` | Optional: server-to-server URL if it differs from `LIVEKIT_URL` |
| `LIVEKIT_TOKEN_TTL_SECONDS` | Join-token lifetime, default 600 |
| `LIVEKIT_NODE_IP` | docker-compose only: the address the local LiveKit server advertises |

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
| No "Join call" button | Set the `LIVEKIT_*` variables (see above) and restart the API; make sure the `livekit` container is running (`docker compose up -d livekit`). |
| Call connects but nobody hears anything / video stays black from another device | `LIVEKIT_NODE_IP` must be an address that device can reach, and UDP 7882 / TCP 7881 must be open. |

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
