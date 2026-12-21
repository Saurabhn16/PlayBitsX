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
| 19 | Calls use LiveKit (SFU) with tokens issued by the API | No media through Node; tokens are short-lived, scoped to one room, and issued only after membership and room-open checks. LiveKit refreshes tokens for connected clients itself. |
| 20 | Calls belong to room membership, not to the game session | A call continues across lobby → game → result → lobby and never touches game state. Leaving or being kicked from the room ends it server-side (`room.memberRemoved` → `call:ended` + LiveKit removal), so a modified client cannot stay in. |
| 21 | Per-player volume via Web Audio gain (`webAudioMix`), stored per tab in sessionStorage | `HTMLMediaElement.volume` caps at 100%; gain allows 0–200%. Mute-all is applied over individual settings without changing them. |
| 22 | Camera off by default; the microphone is requested when the player clicks "Join call" | Permissions are asked only on an explicit action. A denied microphone keeps the player in the call as a listener with a clear message. |
| 23 | The floating panel always snaps to a corner; compact by default below 1024 px | Keeps it off the board: top-right over the side column on desktop, above the board on tablets, above the tab bar on phones. Minimize turns it into a 56 px bubble. Drag and resize use pointer capture, so they never click the board. |
| 24 | The LiveKit SDK is loaded lazily on first join | The main bundle stays about 460 kB instead of about 1.1 MB for players who never join a call. |
| 25 | Rematch is a room-level vote stored as member readiness, started by the platform when the last member accepts | Game-agnostic (gated by the game's `rematch` feature). The room row lock orders votes, so simultaneous last votes start exactly one session; a late vote returns the running one. Declining clears all votes and sends the room to its lobby. Previous results are untouched. |
| 26 | Engines receive `matchNumber` (sessions played in the room, 1-based) | Lets a game rotate who starts in rematches without the platform knowing turn rules; Bingo starts with seat `(matchNumber − 1) mod players`. Every session deals fresh boards. |
| 27 | Player search ranks in SQL with Postgres `fuzzystrmatch` (levenshtein) | Exact → prefix → contains → fewest typos against the start of the username → display name; typo tolerance grows with query length (0/1/2). No index needed at current scale; pg_trgm is the upgrade path. |
| 28 | Scoreboard data comes from the server's public state: line counts by kind (rows/columns/diagonals), the first caller during setup, and match start/end times | No client-side scoring. Counts reveal nothing about board layouts, which stay secret until the end. |
| 29 | Player connection status is platform presence pushed to the session channel (`session:player:connection`) plus `SessionPlayerDto.connected` | Game-agnostic. It never touches game state, and the page refreshes it after its own reconnect. |
| 30 | `bestScore` is stored on PlayerGameStats (backfilled from GameResult); favourite opponent and head-to-head are computed from GameResult on read | Cheap reads for profiles and leaderboards. Favourite opponent shows on your own profile only (like match history); head-to-head shows only your own record against someone. |
| 31 | Login rate limit keyed by client IP + account name; call-token limit keyed by user | Behind the Vercel rewrite, many players share a few proxy IPs, so IP-only keys let them block each other. No client-forgeable header is trusted. |

