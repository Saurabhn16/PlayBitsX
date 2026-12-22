# BitLobby architecture

BitLobby is a multi-game platform. **Platform core** (accounts, social, rooms,
sessions, realtime, stats) knows nothing about any specific game. Each **game
module** owns its rules, state, events, persistence and UI, and plugs into the
core through one small contract. Bingo (2–5 players) is the only game installed.

```
packages/
  game-sdk/        GameEngine + GameDefinition contract, GameRegistry (server side, no deps on the app)
  contracts/       Wire contract shared by API and web
    src/platform/    platform DTOs, zod input schemas, error codes, platform event names
    src/games/bingo/ Bingo's own wire contract (events, config schema, state types)
apps/
  api/             Express 5 + Socket.IO 4 + Prisma 6 (PostgreSQL)
  web/             React 19 + Vite 7 + Tailwind 4 + zustand
```

## Layers and the rules that are enforced

| Layer | API (`apps/api/src`) | Web (`apps/web/src`) | May import |
|---|---|---|---|
| shared | errors, validation, utilities, channel names | UI kit, hooks, format, `game-module.ts` (client game contract) | nothing app-internal |
| infrastructure | database, logging, http errors, socket server/gateway/rate limiter, timers, redis, lifecycle | http client, socket client, storage, store reset | shared |
| core | auth, users, profiles, friends, presence, notifications, invitations, rooms, chat, calls, matchmaking, blocks, game-registry, game-sessions, leaderboards, history, platform event bus | same modules as pages/stores/components | shared, infrastructure |
| games | `games/bingo/*` | `games/bingo/*` | SDK/`shared/game-module`, own contracts, shared, infrastructure — **never core, never another game** |
| composition | `server.ts`, `games/index.ts` | `app/*`, `games/registry.ts` | everything |

`apps/api/tests/architecture/boundaries.test.ts` and `apps/web/tests/architecture.test.ts`
fail the build if: core/infrastructure/shared import a game or game contract, or
mention Bingo at all; a game imports core or another game; or anything other than
the composition root wires games in.

## Game contract (server)

`packages/game-sdk/src/game-engine.ts` — a pure, deterministic state machine.
The runtime gives it an injected clock and RNG (`GameContext`), so engines are
unit-testable and replayable.

| Method | Purpose |
|---|---|
| `initialize(input, ctx)` | Build the initial state from players + validated config |
| `createPlayerState(player, ctx)` | Per-player initial data (Bingo: a shuffled board) |
| `validateAction(state, action, actor, ctx)` | Return `{ ok }` or `{ ok:false, code, message }` (422) |
| `processAction(state, action, actor, ctx)` | Return `{ state, events }` — no I/O |
| `removePlayer(state, playerId, reason, ctx)` | Forfeit/leave handling |
| `getPublicState` / `getPrivateState` | What everyone / one player may see |
| `isComplete`, `calculateResults` | End detection, standings (placement, outcome, score), summary |
| `restoreState(snapshot)` | Validate + upgrade a persisted snapshot |
| `getNextDeadline?(state)` | Optional timer: `{ at, action }` fired by the platform |

`GameDefinition` (`defineGame`) adds: `id`, `displayName`, `minPlayers`,
`maxPlayers`, `configuration` (zod schema + defaults), `supportedFeatures`,
`events` (namespaced inbound/outbound bindings + `stateEvent`) and `persistence`
(`GameStateRepository` load/save), and optionally `relay`: high-rate events from one
player to the others that are not game actions (Draw & Guess strokes). For each relay
event the game gives a parser, an `authorize(state, playerId)` check and a buffer
operation (`append`, `undo`, `clear`); `bufferKey(state)` names the buffer (a new key
starts a new one) and `archive(key, messages)` returns a system action that saves the
closed buffer. The platform does the rest: per-socket rate limit and size cap,
forwarding to the session channel, the in-memory buffer and `session:relay:sync`.
`GameRegistry.register()` rejects bad ids,
reserved/foreign event namespaces, duplicate ids, invalid player bounds and
configs whose defaults do not parse.

## Session runtime (the one place game actions are applied)

`core/game-sessions/game-runtime.ts` — every action, deadline and leave goes
through `execute()`:

1. In-process per-session mutex, then a DB transaction with `SELECT … FOR UPDATE` on `GameSession`.
2. Game id check, idempotency lookup on `(sessionId, requestId)` → `duplicate: true`.
3. Status / participant / active checks, optional `expectedVersion` → `STALE_STATE`.
4. `persistence.load` → `restoreState` → `validateAction` → `processAction` (or `removePlayer`).
5. `persistence.save(previous, next)`, append `GameAction`, bump `stateVersion`.
6. On completion: `GameResult`, `GameHistory`, `PlayerGameStats` (streaks), room back to lobby.
7. After commit: publish the game's events (namespace-checked), push a per-user state
   sync on the game's `stateEvent`, emit `session:*`, fire platform events, re-arm the deadline.

Timers carry the version they were scheduled for (`requestId = deadline:<version>`),
so a stale timer is a no-op. `resumeActiveSessions()` re-arms timers after restart.

## Data model

Platform tables (`prisma/schema/platform.prisma`): `User`, `RefreshToken`,
`Friendship`, `Notification`, `GameRoom` (`gameId`, `config Json`), `RoomMember`,
`GameInvitation`, `ChatMessage`, `GameSession` (`gameId`, `gameVersion`,
`stateVersion`, `config`), `GamePlayer`, `GameAction` (idempotency + audit),
`GameResult`, `GameHistory`, `PlayerGameStats (userId, gameId)`.

Game tables live in their own file (`prisma/schema/games/bingo.prisma`):
`BingoGame`, `PlayerBoard`, `BoardCell`, `CalledNumber`, `BingoLineProgress`,
all keyed by `sessionId`. The game's repository is the only code that touches
them; the platform sees state only through `GameStateRepository`.

## Realtime event ownership

| Owner | Events |
|---|---|
| Platform | `presence:*`, `friend:*`, `notification:*`, `matchmaking:*`, `invitation:*`, `room:*`, `session:*`, `chat:*`, `call:*` |
| Connect Square | `squares:line:draw` (client → server); `squares:line:drawn`, `squares:game:state`, `squares:game:result` |
| Ludo | `ludo:dice:roll`, `ludo:token:move`; `ludo:dice:rolled`, `ludo:move:made`, `ludo:game:state`, `ludo:game:result` |
| Chess | `chess:piece:move`, `chess:game:resign`, `chess:draw:offer`, `chess:draw:respond`, `chess:takeback:request`, `chess:takeback:respond`; `chess:move:made`, `chess:game:state`, `chess:game:result` |
| Draw & Guess | `draw:word:choose`, `draw:guess:send`; relay `draw:canvas:stroke`, `draw:canvas:fill`, `draw:canvas:undo`, `draw:canvas:clear`; `draw:feed:message`, `draw:turn:ended`, `draw:game:state`, `draw:game:result` |
| Bingo | `bingo:board:shuffle`, `bingo:game:start`, `bingo:number:call` (client → server); `bingo:number:called`, `bingo:line:completed`, `bingo:game:state`, `bingo:game:result` (server → client) |

Channels: `user:<id>`, `room:<id>`, `session:<id>`. The socket layer registers
each game's inbound bindings generically (`game-session.socket.ts`): validate the
`GameActionEnvelope` (`sessionId`, `requestId`, `expectedVersion?`, `payload`),
parse the payload with the game's schema, dispatch, ack `{ version, duplicate }`.
On a duplicate or `STALE_STATE` the client is re-sent a fresh state sync.

## Calls (audio/video)

A call (`CallSession`) has its **own lifetime**. It can start with friends or in
a game room, but no room or game decides when it ends, and `core/calls` imports
nothing from games or sessions (an architecture test checks this). It ends when
the last person leaves or the host ends it.

- **Media** goes browser ⇄ LiveKit, in a room named `bitlobby-call-<callId>` by
  the server.
- **State in PostgreSQL:** `CallSession`, `CallParticipant` (`JOINING`, `JOINED`,
  `LEFT`, `REMOVED`, `OUT`) and `CallInvitation` (one row per ring). Every change
  goes through `change()`: one transaction under a row lock, then `settle()`
  (host handover, end when empty), then events after the commit. A partial unique
  index allows one live call per game room.
- **Who may join:** people who are or were in the call, people with an open
  invitation, and members of the call's open game room. Not people the host
  removed (until the host invites them again) and nobody new while it is locked.
  At most 16 people.
- **Tokens:** `POST /api/calls/:id/token`, or `/api/calls/rooms/:roomId/token` for
  a room's call. Valid for 2 minutes, one LiveKit room, no data channel.
- **Presence:** `call:join` / `call:leave` / `call:status` name a call or a room.
  `call:state` goes to the `call:` channel with full details and to the `room:`
  channel with only who is there. A lost connection keeps its place for 60 s.
- **Host:** passes to whoever has been in the call longest, and does not return.
- **Ringing:** 45 s, then a missed-call notification; the invitation still lets
  the person in while the call runs.
- **One call per person:** joining another call leaves the first one.
- **Upkeep:** `sweep()` applies whatever is due, read from the database; timers only
  wake it. `reconcile()` (every 30 s) compares with LiveKit's list, disconnects
  anyone who should not be there and notices who is gone. `resume()` runs at boot.
- **Game rooms:** a kick (or leaving a quick match) ends your place in the room's
  call, through `room.memberRemoved`. Leaving a normal room does not.
- **Blocking (`core/blocks`):** ends the friendship and stops friend requests,
  search results, calls and invitations both ways. In a shared call the person
  who blocked is warned before joining.
- **Web (`core/calls`):**
  - `CallDock` (mounted in the app layout) keeps the call alive across pages,
    rings incoming calls and shows the floating panel.
  - `CallPage` (`/calls/:callId`) shows the call full size, and what you need to
    know before joining. The panel hides there.
  - `mergePeople` combines LiveKit's participants with the server's list, so
    someone reconnecting stays visible.
  - `useCallRoom(roomId)` lets lobby and game pages mark the current room.
  - `CallSession` wraps the LiveKit `Room` (Web Audio mixing, so per-player
    gain can reach 200%; one audio element per track, cleaned up on
    disconnect).
  - The LiveKit SDK is loaded on first join.
  - Panel geometry (corner docking, clamping, aspect-locked resize) is pure,
    unit-tested code.


`shared/game-module.ts` defines `ClientGameModule` (`SessionView`, optional
`ConfigFields`, `HistoryView`, display metadata). `app/providers.tsx` injects
`games/registry.ts` through `GameModulesProvider`. Platform pages render game
UI only through that context:

- `GameSessionPage` loads the session, subscribes the session + room channels, and
  renders the module's `SessionView` with platform-provided `chat`, `leave`, `backToRoom`.
- `RoomLobbyPage` renders the module's `ConfigFields`; `MatchDetailPage` its `HistoryView`.
- Dashboard, quick match, rooms, invitations, leaderboards, history and profile work for any game in the catalog.

## Adding a game (walkthrough)

Example: a turn-based game with id `dots`. Connect Square (`squares`) was added
exactly this way: see `packages/contracts/src/games/squares`, `apps/api/src/games/squares`
and `apps/web/src/games/squares`.

1. **Contract** — `packages/contracts/src/games/dots/index.ts`: `DOTS_GAME_ID`,
   `DotsEvents` (all names start with `dots:`), `DotsConfigSchema`, payload
   schemas, public/private state types. Add the `./games/dots` export.
2. **Server module** — `apps/api/src/games/dots/`:
   `dots.engine.ts` (implements `GameEngine`), `dots.rules.ts`, `dots.validation.ts`,
   `dots.events.ts` (inbound bindings with payload parsers, outbound mapping, `stateEvent: 'dots:game:state'`),
   `dots.repository.ts` (`GameStateRepository`), `dots.module.ts` (`defineGame({...})`), `tests/`.
3. **Storage** — `apps/api/prisma/schema/games/dots.prisma` with tables keyed by
   `sessionId` (plus back-relations on `GameSession`/`GamePlayer`), then
   `pnpm db:migrate`. A game that needs no relational queries may store a JSON
   snapshot in its own table instead; the runtime does not care.
4. **Register** — one line in `apps/api/src/games/index.ts` (`installedGames`).
   The catalog (`GET /api/games`), room creation/validation of `config`,
   matchmaking buckets (by `gameId` and size), invitations, chat, sessions,
   timers, results, history, leaderboards and notifications now work for `dots`
   with no platform change.
5. **Client module** — `apps/web/src/games/dots/` with `index.ts` exporting a
   `ClientGameModule` (`SessionView`, `ConfigFields`, `HistoryView`), its own
   store/hooks/services listening to `dots:*` events and sending
   `GameActionEnvelope`s; one line in `apps/web/src/games/registry.ts`.
6. **Verify** — the architecture tests keep the new module isolated; add engine
   unit tests and an integration test that plays a game through the real server.

What the game must **not** do: import `core/*`, open its own socket handlers or
routes, write platform tables, or reuse another game's code.

## Scaling notes

Single instance today: presence, matchmaking queue, session mutex and timers are
in-process. Socket fan-out can already use Redis (`REDIS_URL` enables the
adapter). Moving to several API instances needs those four pieces moved to Redis
(locks/queues) — the DB row lock + versioning already prevent double-applied
actions. See `docs/implementation/KNOWN_ISSUES.md`.
