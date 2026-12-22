# Test report — 2026-12-20

Environment: Windows 11, Node 24.13, PostgreSQL 16 (Docker), pnpm 9.15.9 via corepack.

| Suite | Command | Result |
|---|---|---|
| Typecheck (contracts, game-sdk, api, web) | `pnpm -r typecheck` | ✅ clean |
| game-sdk registry | `pnpm --filter @bitlobby/game-sdk test` | ✅ 7 / 7 |
| API unit + architecture (bingo engine 19, board 6, module 3, matchmaking queue 3, login rate key 2, boundaries 6) | `pnpm --filter @bitlobby/api test` | ✅ 39 / 39 |
| Web unit + architecture (boundaries, board utilities, store, call logic) | `pnpm --filter @bitlobby/web test` | ✅ 28 / 28 |
| API integration, real server + Postgres + Socket.IO clients | `pnpm test:integration` | ✅ 32 / 32 |
| Builds | `tsup` (api `dist/main.js`), `vite build` (web) | ✅ |
| Production bundle boot | `node dist/main.js` → `GET /api/health` | ✅ `{"status":"ok"}` |
| Docker images + compose `app` profile | `docker compose --profile app build/up` → `:8080/api/health`, SPA route, `/api/games`, Socket.IO handshake via nginx | ✅ (migrations applied on boot) |
| Browser drive (headless Chrome, 3 users) | local Playwright script against `vite` + API | ✅ no console/page errors |

## Responsive check (2026-12-21)

Headless Chrome drove the full flow at **phone 390×844 (touch)**, **tablet 820×1180** and **desktop 1440×1000**:

- **Flow:** login → dashboard → Friends → account menu → notifications → lobby → a full 2-player game (by tap on touch sizes) → result → leaderboard → match detail.
- **Result:** at every size, no page was wider than the screen (no sideways scrolling) and there were no console or page errors.

## Independent calls, plan phase S1 (2026-12-22, branch `feature/independent-calls`)

| Suite | Result |
|---|---|
| Typecheck: API, web | ✅ clean |
| Unit + architecture: API / web | ✅ 90 / 44 |
| API integration, 9 files in 4 shards with a database each (`calls.lifecycle.test.ts` adds 15) | ✅ 57 / 57 |
| Migration compared with the Prisma schema | ✅ no difference |
| Builds: `tsup`, `vite build` (main 526 kB) | ✅ |
| Headless Chrome with fake camera/mic and LiveKit 1.9.0; desktop, tablet and phone sizes | ✅ 29 / 29 |

- **Browser run:** start with two friends, ring and join on a phone, decline, a friend's friend joins (scenario C), a Bingo game during the call, leaving game and room, refresh, closed tab, host handover, one person remaining (scenario F), removal, end for everyone, video with preview, second tab, blocking.
- **Bugs found and fixed there:** your own camera went black when a second person joined; toasts covered the call controls on phones; the host was told that the host had ended the call.
- **Not tested:** real Android and iPhone devices.

## Audio/video calls (2026-12-21, branch `feature/audio-video-calls`)

| Suite | Result |
|---|---|
| Typecheck, all 4 packages | ✅ clean |
| Unit: game-sdk / API / web (web adds 14 call tests: geometry, audio prefs, speaker selection) | ✅ 7 / 35 / 28 |
| API integration (adds `calls.test.ts`, 8 tests) | ✅ 24 / 24 |
| Builds: `vite build` (main 462 kB, LiveKit chunk loaded on join), `tsup` bundle boots, `/api/calls/config` → enabled | ✅ |
| Browser suite against a real LiveKit 1.9.0 server: headless Chrome with fake camera/mic, 2 + 5 + 2 players | ✅ 22 / 22 |

**API integration (`calls.test.ts`)** covers:
- Tokens: signed with the configured secret; one room only; minimal grants; TTL ≤ 600 s.
- Refusals: non-member 403, anonymous 401, unknown room 404, closed room 409.
- Presence: broadcast, idempotent joins, cleanup on disconnect, multi-tab.
- Eviction: kicked and leaving members get `call:ended` and are removed from LiveKit; the LiveKit room is deleted when the room closes.
- Gameplay isolation: joining or leaving a call leaves the game version unchanged; the call survives the game ending.

**Browser suite (the 15 requested scenarios, plus extras):**
- 2 players: real audio, speaking indicator, no video until enabled.
- 5 players on desktop, laptop, tablet and phone: 4 remote audio elements each, 4 thumbnails, remote cameras rendered.
- Mic toggle seen remotely.
- Camera toggle: remote frames decoded; capture stops when turned off.
- Volume 0–200%: Web Audio gain measured at 1.5 and 2.0.
- Local mute leaves the other player's mic and hearing untouched; mute-all keeps per-player settings.
- Drag across the board and release on a playable cell: game version unchanged. Then: corner docking, resize with aspect lock, max 560 / min 240, reset, persisted layout. A direct board click still plays.
- Minimize (call continues; dragging the bubble does not restore it), compact, fullscreen, Esc.
- Leave and rejoin with no duplicate audio.
- Refresh auto-rejoins.
- Network: signal drop while offline shows "Reconnecting" and recovers; a LiveKit outage (`docker pause`) recovers on both sides.
- Duplicate tab ends the older tab's call.
- Game ends (forfeit) with the call still connected.
- Phone: compact above the tab bar, no overflow, touch drag, taps without zoom. Tablet: compact top-right. The panel covers no board cell on desktop, laptop or tablet.
- Unauthorized: outsider 403, anonymous 401, forged token rejected by LiveKit, no join button for outsiders.
- Cleanup: no audio/video elements or session left; LiveKit participant removed. Leaving the room ends the call server-side, and an ex-member cannot rejoin; closing the room deletes the LiveKit room.
- Microphone permission denied: user stays in the call, listen-only, with a message.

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

## Rematch and friend search (2026-12-21)

- **Integration (5 rematch + 1 search):**
  - Rematch: a vote waits for the others and outsiders are refused; simultaneous last votes start exactly one session; the first caller rotates and boards are fresh; a decline clears all votes and emits `room:rematch:declined`; a cancelled vote counts as not voted.
  - Search: ranking order, typos (transposition, wrong letter), LIKE wildcards treated as text, the searcher excluded.
- **Engine unit:** the first caller rotates p1 → p2 → p3 → p1 over matches 1–4.
- **Browser (headless Chrome, 2 players, Vite + API on the test DB): ✅ 4 / 4, no console errors**
  - A typo (`bne_…`) finds `ben_…`, Add shows "Requested", and Ben sees the request.
  - A full game, then the Rematch → Accept flow starts a new session for both.
  - Ben starts match 2, and every call alternates.
  - Decline moves both players to the room lobby, and both matches stay in history.

## Live scoreboard, results and stats (2026-12-21)

- **Engine unit:** line counts by kind, the first caller announced during setup (match 2 → seat 2), and match timing.
- **Integration:**
  - A dropped socket emits `session:player:connection` false, then true after a reconnect, and `GET /api/sessions/:id` reflects it.
  - After a match: `bestScore` equals the player's line count, the favourite opponent is set on your own profile only, and head-to-head matches the recorded outcomes.
- **Browser (3 players, Vite + API on the test DB): ✅ 6 / 6, no console errors**
  - "You call first" / "Calls first" shown during setup.
  - The live scoreboard shows LIVE and "6 / 25" numbers called.
  - A closed tab shows as Offline to the others and clears on return.
  - The result shows "Lasted m:ss · N numbers called", line kinds and the record card.
  - Profiles show the favourite opponent and head-to-head.
  - The phone layout has no horizontal overflow.
- **Regressions:** the rematch/search browser suite still passes 4 / 4. The search's swapped-letter case (`bne_kk` → `ben_kk` first) is covered by integration.

## Connect Square (2026-12-21, branch `feature/connect-square`)

- **Unit and integration:**
  - Engine 12 tests: auto board size, first player rotates by match, box completion keeps the turn, double boxes, board-complete finish and ties, timeouts pick a safe line, 3 timeouts forfeit, leaving, restore from moves.
  - Web board helpers 3 tests: keyboard neighbours reach every line on 3×3–7×7, tap areas.
  - API unit 51/51, integration 37/37: full 2- and 4-player games through the real server (wrong turn and taken line rejected, scores, winners, best score, history), reconnect gets the board, rematch starts a fresh board with the other player first. Web 35/35, SDK 7/7, typecheck clean, build passes (the game view is a 2.8 KB gzip chunk).
- **Browser (Vite + API on the test DB): ✅ 9 / 9, no console errors**
  - The catalog card creates a room; the board size setting is saved.
  - Desktop mouse and phone (390×844, touch) play one game: clicking draws in the player's colour and passes the turn; with tap-twice on, the first tap only selects; arrow keys + Enter draw.
  - The game is played to the end on a 3×3 board: 9 boxes, 24 lines, feed shows boxes and extra turns.
  - The result banner, record ("Most boxes") and "24 / 24" lines drawn; no sideways scrolling on the phone; history shows the final board.
- **Regressions:** Phase 0 7/7, scoreboard 6/6, rematch/search 4/4.
- **Bug found and fixed:** a player who opened the lobby right before the host pressed Start never left it (their socket was still connecting, so `session:started` was missed). The lobby now loads the room over HTTP at once and sends active players into the running game (decision 40).

## Phase 0: platform for five games (2026-12-21)

- **Unit and integration:**
  - Web 32/32, including the architecture rules: the shell is injected, so games never import `core`.
  - The new unit tests cover score ranking (ties, forfeits) and the clock offset.
  - API unit 39/39. Integration 33/33, including a `clock:sync` test.
  - SDK 7/7. Typecheck is clean, and the web build passes (the Bingo view is now its own 4.8 KB gzip chunk).
- **Browser (Vite + API on the test DB): ✅ 7 / 7, no console errors**
  - PlayBits appears in the header and the tab title.
  - A catalog card opens the game sheet; it is in the URL, and Escape and Back close it.
  - On phones the sheet is a full-width bottom sheet with no overflow.
  - Alert settings persist after a reload.
  - A device clock 1 hour fast still shows "2:00" for a 120 s timer.
  - The phone shell keeps a half-typed chat message across tab switches.
  - A hidden tab gets "● Your turn — PlayBits" when the turn arrives, and the title is restored when the tab is visible again.
- **Regressions:** scoreboard suite 6/6 and rematch/search suite 4/4.
- **Bugs found and fixed:**
  - A lazy game view missed its first snapshot (decision 35).
  - The catalog grid grew wider than a phone screen; the overflow check now compares against the layout width.
  - Chrome logged a blocked `navigator.vibrate` on a tab that had never been tapped.


## Ludo, Chess, Draw & Guess (2026-12-22, branch `feature/remaining-games`)

- **Unit and integration:**
  - Engines: Ludo 16 tests (board geometry; a 6 to leave base, exact roll home or bounce; seating and first-roller rotation; passing when nothing can move; only-move auto-play and rolling again on a 6; waiting for a choice; a third 6; rejected actions; captures, safe squares and the bonus switch; full rankings and quick game; timeouts and forfeits; leaving; restore), Chess 11 tests (colours and the rematch swap; checkmate with standings and PGN; stalemate and threefold draws; illegal and out-of-turn moves; clocks start after both first moves, with increment; first-move abort with no result; loss on time unless the opponent cannot mate; draw offers; takebacks; resign and leave; restore), Draw & Guess 9 tests (word list; guess matching and close guesses; three private word choices; auto-pick and hints at 50% and 75%; scoring by time and order with the word kept secret; full rounds and the winner; drawer leaving and too few players; only the drawer draws and each drawing is saved; restore and per-viewer feed).
  - Platform relay 2 tests (authorisation, buffering, undo/clear, archive on a new turn).
  - Web helpers: Ludo board geometry 3, chess material/clock/move pairs 2, canvas undo semantics and flood fill 2.
  - API unit 89/89, integration 42/42: full Ludo game through the real server; chess checkmate with history and PGN, draw offer and takeback; Draw & Guess with relayed strokes (a guesser's stroke dropped), `session:relay:sync`, wrong/correct guesses that never leak the word, the reveal, the saved drawing, room chat refused with `CHAT_DISABLED`, players leaving. Web 42/42 (architecture rules included), SDK 7/7, typecheck clean, build passes; each game view is its own chunk and chess.js loads only with chess.
- **Browser (Vite + API on the test DB), no console errors:**
  - **Ludo ✅ 7/7:** room settings (Quick game, timer) saved; 8 tokens on opposite corners; Space rolls; a full 2-player game, desktop mouse and keys 1–4 against phone taps (about 180 rolls); result, record ("Most captures"); no sideways scrolling on the phone; final board in history.
  - **Chess ✅ 11/11:** 3+2 and host-plays-white saved; each side sees its own colour at the bottom, two clocks; tap-tap with legal-move dots; a draw offer shown and declined (and the offerer must wait); phone taps; a typed move (SAN); drag to mate (1. f3 e5 2. g4 Qh4#); clicking an earlier move shows that position; record shows Draws; history final position and PGN download (`1. f3 e5 2. g4 Qh4# 0-1`).
  - **Draw & Guess ✅ 10/10 (3 players, one on a phone):** 2 rounds of 60 s saved; three word cards for the drawer only; no Chat tab; strokes, a fill and undo arrive live on both other screens; a wrong guess shown to all, a close guess only to the guesser; correct guesses scored without the word, then the reveal; 6 turns with every player drawing; gallery of 6 drawings with a PNG save; record ("Best score"); history gallery.
- **Bugs found and fixed:**
  - The guess feed's auto-scroll effect returned `scrollIntoView()`, which current Chrome makes return a Promise; React took it for a cleanup function and the page crashed on the first guess.
  - A settings checkbox snapped back until the save returned (decision 49).
  - A player could show as Offline to the others right after the game started (decision 50).
  - The Bingo integration test used `chess` as its example of an unknown game.
