# Test report — 2026-12-20

Environment: Windows 11, Node 24.13, PostgreSQL 16 (Docker), pnpm 9.15.9 via corepack.

| Suite | Command | Result |
|---|---|---|
| Typecheck (contracts, game-sdk, api, web) | `pnpm -r typecheck` | ✅ clean |
| game-sdk registry | `pnpm --filter @bitlobby/game-sdk test` | ✅ 7 / 7 |
| API unit + architecture (bingo engine 17, board 6, module 3, matchmaking queue 3, boundaries 6) | `pnpm --filter @bitlobby/api test` | ✅ 35 / 35 |
| Web unit + architecture (boundaries 5, board utilities 6, store 3) | `pnpm --filter @bitlobby/web test` | ✅ 14 / 14 |
| API integration, real server + Postgres + Socket.IO clients | `pnpm test:integration` | ✅ 16 / 16 |
| Builds | `tsup` (api `dist/main.js`), `vite build` (web) | ✅ |
| Production bundle boot | `node dist/main.js` → `GET /api/health` | ✅ `{"status":"ok"}` |
| Docker images + compose `app` profile | `docker compose --profile app build/up` → `:8080/api/health`, SPA route, `/api/games`, Socket.IO handshake via nginx | ✅ (migrations applied on boot) |
| Browser drive (headless Chrome, 3 users) | local Playwright script against `vite` + API | ✅ no console/page errors |

## Responsive check (2026-12-21)

Headless Chrome drove the full flow at **phone 390×844 (touch)**, **tablet 820×1180** and **desktop 1440×1000**:

- **Flow:** login → dashboard → Friends → account menu → notifications → lobby → a full 2-player game (by tap on touch sizes) → result → leaderboard → match detail.
- **Result:** at every size, no page was wider than the screen (no sideways scrolling) and there were no console or page errors.

## Integration coverage

- **Bingo 2 and 5 players:** full games end to end, results, history and stats recorded.
- **Room rules:** capacity, readiness, host-only start, minimum players.
- **Leaving:** a leave mid-game forfeits; the last player standing wins.
- **Reconnect:** resubscribe and receive the same board.
- **Concurrency:**
  - 8 concurrent calls apply exactly once;
  - idempotent retries;
  - stale `expectedVersion` returns `STALE_STATE` and a resync;
  - envelope and payload validation;
  - deadlines run through the pipeline and stale timers are ignored.
- **Platform:**
  - refresh rotation and reuse detection;
  - socket auth;
  - friends, presence and notifications;
  - invitations and chat;
  - matchmaking into an auto-started session;
  - catalog and profiles.

## Browser drive (manual verification script)

1. Alice and bob sign in; the dashboard renders the catalog, rooms and friends with presence.
2. Both join `BINGO1` by code. Bob is ready and alice starts the game, so both are sent to `/play/:id`.
3. Bob shuffles, alice starts the calling phase, and the players alternate turns through the UI until a result:
   - run 1: alice won;
   - run 2: a shared victory, with both finishing on the same call.
4. History, match detail (final boards), leaderboard and the notifications dropdown render.
5. Carol and bob use **Quick match** (2P) and are both taken into a new game.

The only console errors in run 1 were the expected 401s from a refresh attempt
on the login page. Bootstrap now skips the refresh when no session hint exists,
and run 2 had zero errors.
