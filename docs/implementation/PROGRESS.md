# Progress

## Done

- **Workspace:** pnpm monorepo, `@bitlobby/*` scope (was `@bingo/*`), shared `tsconfig.base.json`.
- **game-sdk:** engine/definition contract, validated `GameRegistry`.
- **contracts:** platform DTOs, zod schemas, error codes and event names; the Bingo wire contract.
- **API platform core:**
  - auth with refresh rotation;
  - users, profiles, friends, presence, notifications, invitations;
  - rooms with host, ready, kick and settings; chat; matchmaking;
  - game registry and catalog, session runtime with timers, results, history, stats and leaderboards.
- **API Bingo module:** engine, rules, validation, events, repository over its own tables, and the module definition.
- **Database:** multi-file Prisma schema, initial migration, seed (alice/bob/carol, room `BINGO1`).
- **Web app shell:** auth pages, layout, realtime wiring for friends, notifications, invitations, matchmaking and session start.
- **Web pages:** dashboard (catalog, quick match, rooms, join by code), room lobby (game config fields, invites, chat), the generic game session page, history and match detail, leaderboards, profile, settings.
- **Web Bingo module:**
  - session view with board, shuffle, host start, turn countdown, hints, players, call history, feed, results and revealed boards;
  - lobby config fields and history view.
- **Responsive UI:** phone (< 768px) bottom tab bar + account menu + Friends page, full-width notification sheet and toasts, scrollable leaderboard, compact Bingo player strip and tighter board; tablet/desktop top nav; friends sidebar from 2xl.
- **Audio/video calls (branch `feature/audio-video-calls`):**
  - **Server and contracts:** LiveKit dev server in compose; API token endpoint with membership checks; `call:*` presence events; eviction on leave, kick or room close.
  - **Floating call panel:** expanded, compact, minimized and fullscreen modes; drag, resize, corner docking and reset; per-player 0–200% volume, local mute and mute-all; output device; screen share.
  - **Connection handling:** reconnect and auto-rejoin, rejoin after a page refresh, duplicate-tab handling, permission errors.
- **Rematch:** Accept/Decline vote on the result screen; starts the next match automatically when everyone accepts, rotates the first caller, deals fresh boards; a decline returns everyone to the lobby.
- **Platform for 5 games (Phase 0):**
  - A game catalog with a game sheet (rules, quick match, create room, your record, top players).
  - A shared session layout with phone Feed/Chat tabs, a shared scoreboard and turn timer.
  - Turn alerts (sound, vibration, background-tab title, opt-in notifications) and a Game alerts section in Settings.
  - Countdowns that don't depend on the device clock, game views loaded on demand, and the PlayBits brand.
- **Connect Square (dots and boxes), 2–4 players:**
  - Server module with its own tables (game, players, append-only moves), auto board size (4×4 for 2 players, 5×5 for 3–4) or 3×3–7×7, extra turn on a box, safe-line timeouts, 3 timeouts forfeit.
  - SVG board with seat colours plus shapes, whole-board tap areas, optional tap-twice on phones (on by default from 6×6), arrow keys + Enter, a moves feed, results, record and a history replay.
  - Shared result banner and seat colours/shapes, used by Bingo too.
- **Live scoreboard:** ranked positions, B-I-N-G-O progress, rows/columns/diagonals, current caller, first caller in setup, offline players, numbers called.
- **Results and stats:** match duration and numbers called on the result screen, the player's updated record, best score ("Most lines"), favourite opponent and head-to-head on profiles.
- **Friend search:** search-as-you-type with typo-tolerant ranking; Add, Accept, Requested and Friends states in the results.
- **Tests:** engine/board/module/registry unit tests, API and web architecture tests, multiplayer/concurrency/platform integration tests, web store and utility tests.
- **Delivery:** Dockerfiles (api runs `migrate deploy` then starts; web is nginx with an API proxy), compose profiles, CI workflow, PowerShell scripts.

## Old → new file mapping (frontend Bingo and runtime)

| Old (HEAD) | New |
|---|---|
| `apps/web/src/games/bingo/pages/BingoGame.tsx` | `apps/web/src/games/bingo/pages/BingoSessionView.tsx` (+ platform `core/game-sessions/pages/GameSessionPage.tsx`) |
| `…/games/bingo/components/BingoBoard.tsx`, `Cell.tsx` | `apps/web/src/games/bingo/components/BingoBoard.tsx` |
| `…/games/bingo/components/PlayerPanel.tsx` | `apps/web/src/games/bingo/components/PlayerPanel.tsx` |
| `…/games/bingo/components/Chat.tsx` | `apps/web/src/core/chat/components/ChatPanel.tsx` (platform-owned, passed to games) |
| `…/games/bingo/services/bingo.service.ts` | `apps/web/src/games/bingo/services/bingo.socket.ts` |
| `…/games/bingo/store/bingo.store.ts` | `apps/web/src/games/bingo/stores/bingo.store.ts` |
| `apps/web/src/components/ui/toast.tsx` | `apps/web/src/shared/components/toast.tsx` |
| `apps/api/src/game-platform/runtime/game-runtime.service.ts`, `state/state-version.service.ts`, `actions/idempotency.service.ts`, `persistence/game-session.repository.ts` | `apps/api/src/core/game-sessions/game-runtime.ts` (+ `game-session.service.ts`, `game-completion.ts`) |
| `apps/api/src/game-platform/registry/bingo.registration.ts` | `apps/api/src/games/bingo/bingo.module.ts` + `apps/api/src/games/index.ts` |
| `apps/api/src/sockets/handlers/game.handler.ts` | `apps/api/src/core/game-sessions/game-session.socket.ts` (generic) + `games/bingo/bingo.events.ts` |
| `apps/api/src/sockets/**`, `routes/**`, `modules/**` | `apps/api/src/infrastructure/socket/*` and `core/<module>/*.routes.ts` / `*.socket.ts` |

## Next

- Redis-backed presence/matchmaking/locks/timers for multi-instance deploys.
- Lint config, Playwright e2e in CI (local headless-Chrome scripts were used for verification, including the call suite against a real LiveKit server).
- Calls: a TURN server (LiveKit Cloud or `turn` config) for players behind strict NATs; Redis-backed call presence for multi-instance deploys.
