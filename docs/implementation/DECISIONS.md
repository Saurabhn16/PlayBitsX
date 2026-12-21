# Implementation decisions

| # | Decision | Why |
|---|---|---|
| 1 | Modular monolith, one API process, workspace packages for contracts and SDK | Spec forbids microservices; packages give compile-time boundaries without deployment cost. |
| 2 | Source-only TS packages (`exports` → `src/*.ts`), bundled into the API by tsup and into the web by Vite | No package build step, no stale `dist` between packages. |
| 3 | Engines are pure state machines with injected clock + RNG | Deterministic unit tests (seeded mulberry32), replayable, no I/O in game rules. |
| 4 | One runtime pipeline (`GameRuntime.execute`) for actions, deadlines and leaves | Locking, idempotency, versioning, persistence and completion live in one place instead of in each game. |
| 5 | Row lock (`SELECT … FOR UPDATE`) + `stateVersion` + `(sessionId, requestId)` unique key | Exactly-once application under concurrent clicks and client retries; stale clients get `STALE_STATE` + a resync. The in-process mutex only reduces lock contention. |
| 6 | Game state stored in the game's own tables behind `GameStateRepository` | Spec requires isolated game entities (PlayerBoard, BoardCell, CalledNumber, BingoLineProgress); the platform never reads them. |
| 7 | Prisma multi-file schema (`schema/platform.prisma`, `schema/games/*.prisma`) | Each game owns its schema file; one migration history. |
| 8 | Event names namespaced per game and validated at registration and at publish time | Clear ownership; a game cannot emit platform events. |
| 9 | Platform event bus (`core/events/platform-events.ts`) | Rooms, notifications, presence and friends react to session/room changes without import cycles. |
| 10 | Deadlines as engine output (`getNextDeadline`) fired through the runtime with the scheduled version | Timeouts follow the same validation/persistence path as player actions; stale timers are harmless. |
| 11 | JWT access token in memory + rotating refresh token (hashed, httpOnly cookie on `/api/auth`, reuse detection revokes the family) | No token in localStorage; stolen refresh tokens are detected. A localStorage *hint* (boolean) only avoids a pointless refresh call for anonymous visitors. |
| 12 | Bingo rules: boards are permutations of 1–25, called numbers mark every board, 12 lines, `winningLines` default 5, simultaneous winners all win, leave = forfeit, last player standing wins, 3 consecutive timeouts = forfeit | Classic "number-calling" Bingo for 2–5 players; rules are configurable per room via `BingoConfigSchema`. |
| 13 | Web: `ClientGameModule` contract in `shared/`, games injected via context from the app shell | Mirrors the server SDK; platform pages never import a game. |
| 14 | Platform page owns session + room channel subscriptions; the game view only listens to its own events | Re-subscription on reconnect is generic; the server answers each subscribe with a full snapshot, so games need no reconnect logic. |
| 15 | Integration tests use a separate `*_test` database with `migrate deploy` + `TRUNCATE`, never `migrate reset` | Non-destructive to dev data; `migrate reset` is reserved for an explicit, confirmed script. |
| 16 | Prisma CLI is a runtime dependency of the API image | The container applies pending migrations (`migrate deploy`) on start. |
| 17 | Vite 7 (not 6) | Vitest 3.2 ships with Vite 7 types; one Vite major avoids plugin type conflicts. |
| 18 | Responsive layout by screen width (Tailwind breakpoints), no manual mobile/desktop toggle | Follows rotation and resizing automatically; phones get a bottom tab bar, compact header with account menu, Friends tab and a compact in-game player strip; `2xl` screens get the friends sidebar. |
