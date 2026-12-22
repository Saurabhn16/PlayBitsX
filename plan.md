# PlayBits — games, calls and chat: plan and UI/UX design

**Date:** 2026-12-22

- **Part 1 (sections 1–8), the five games:** agreed and built. Ratings and later extras remain.
- **Part 2 (sections 9–23), social calls, group chat and continuous play:** approved with the recommended answers; phase S1 is built. Start with section 10 (the model), section 12 (the screens) and section 23 (the decisions).

| # | Game | Players | Game id | Status |
|---|---|---|---|---|
| 1 | Bingo | 2–5 | `bingo` | Live (scoreboard and stats in PR #4) |
| 2 | Ludo | 2–4 | `ludo` | Merged (PR #7) |
| 3 | Connect Square (Dots and Boxes) | 2–4 | `squares` | Live (PR #6) |
| 4 | Draw & Guess | 3–10 | `draw` | Merged (PR #7) |
| 5 | Chess | 2 | `chess` | Merged (PR #7) |

Connect Four is out of the lineup. Nothing for it exists in the code, so nothing needs removing.

---

## 1. Principles

1. **One platform, five game modules.** Each game follows the existing module recipe (`docs/architecture/ARCHITECTURE.md`, "Adding a game"):
   - a contract in `packages/contracts/src/games/<id>`;
   - a server module in `apps/api/src/games/<id>`;
   - its own Prisma schema file in `prisma/schema/games/<id>.prisma`;
   - a client module in `apps/web/src/games/<id>`.

   Accounts, rooms, invitations, matchmaking, chat, calls, presence, rematch, history, stats and leaderboards stay in the platform and are reused, never copied.
2. **The server decides everything.** The client renders the server's public and private state and sends intents. The server owns dice rolls, the secret word, clocks and line checks.
3. **Secrets stay private.** Hidden information goes through `getPrivateState`, never public state. Examples: Bingo boards, the word in Draw & Guess.
4. **Build platform work before the game that needs it.** It lands as a generic SDK or UI feature, not inside a game. The only SDK extension planned is the real-time relay for Draw & Guess (section 3.2).
5. **Phone first, desktop rich.** Every game is fully playable one-handed on a 360 px wide phone, and uses the extra room on desktop.

---

## 2. What already exists (reused as-is)

- **SDK** (`GameEngine`, `GameDefinition`):
  - `initialize`, `validateAction`, `processAction`, `removePlayer`;
  - public and private state;
  - `getNextDeadline` timers, `calculateResults` standings, `restoreState`;
  - `matchNumber` for rotating the first player;
  - seeded `ctx.random` and `ctx.now`.
- **Rooms:** up to 16 seats, checked against each game's min/max. Matchmaking queues per game and player count. Invitations, friends.
- **Session platform:**
  - per-session row lock and transactions;
  - socket routing of `<id>:*` events;
  - reconnect sync;
  - live `connected` status for each player;
  - forfeits, rematch votes, results.
- **Records:** GameResult, PlayerGameStats per game (wins, streaks, `bestScore`), history, profiles (favourite opponent, head-to-head), leaderboards per game.
- **Calls and chat:** LiveKit calls per room (the camera starts off), text chat.
- **UI kit:** Tailwind 4 theme (navy surfaces, indigo/violet brand), `Card`, `Badge`, `Avatar`, toasts, phone tab bar, notification bell.

---

## 3. Platform work (before and alongside the games)

### 3.1 Phase 0: generic pieces the new games need

| Item | What | Why |
|---|---|---|
| Game catalog | Dashboard grid of 5 game cards, plus a game detail sheet (section 5.2) | Discovery for 5 games |
| `RoomSettings` slot | `ClientGameModule.RoomSettings` component, edited by the host in the lobby and checked by the game's config schema on the server | Each game has its own options (time control, grid size, rounds) |
| Seat presentation | `ClientGameModule.seatLabel(seat)`, e.g. Ludo colours and chess White/Black, plus a "Swap / Randomise" host control | Lobby and scoreboard show the role of each seat |
| `GameShell` layout | Platform layout used by all session views. Slots: `status`, `board`, `scoreboard`, `feed`, `actions`; the platform provides the chat, call and rematch slots | Stops each game rebuilding the page frame, the side rail and the phone bottom sheet |
| `Scoreboard` primitive | Pulled out of Bingo's `PlayerPanel`: rank, avatar, name, Offline/Forfeited/Winner/Turn badges. The game renders only its metric cells | Five live scoreboards, one set of behaviours |
| `TurnTimer` | Ring/bar countdown driven by the server's deadline and corrected for clock skew (server time sent with state) | Shared by Bingo, Ludo, Squares and Draw; chess has its own clocks |
| Your-turn alerts | Tab title "● Your turn", optional notification while the tab is hidden, sound and vibration (settings toggles) | Turn games are often played in a background tab |
| Sound manager | Per-game sound sets, master mute and volume, quieter during calls | Dice, moves, captures, ticking |
| Lazy game modules | `React.lazy` per game view | Chess rules and canvas code load only when needed |
| Score label per game | Already in PR #4 as `scoreLabel`. Add `scoreLabel: null` to hide it (chess) | Profiles and result cards |

### 3.2 SDK extension: real-time relay (Draw & Guess only)

Drawing sends 20–40 small messages a second. Running each one through `processAction` (row lock, transaction, saved state) would be wasteful. The plan:

- **`GameDefinition.relay`** (optional):
  - `{ [event]: { parse(payload), authorize(state, playerId) } }`.
  - The platform checks the sender, enforces a rate limit (about 40/s) and a size limit (2 KB), then broadcasts to the session without saving each message.
- **A per-session buffer** (in memory, or Redis when there is more than one instance) holds the current round's strokes. A player who reconnects or joins late gets the current canvas.
- **When a round ends,** the engine saves the drawing through a normal action. It feeds the end-of-game gallery and history.
- **Undo and clear** are relay messages. The server buffer applies them too, so a replay is exact.

### 3.3 Ratings and ranked play (roadmap P1)

- **OpenSkill (Plackett-Luce, MIT licence):** one rating per player per game. It handles 2–10 players, placements and ties, so one system covers all five games.
- **Storage:** μ/σ in `PlayerGameStats`. The displayed rating is `round((μ − 3σ) × 40 + 1000)`.
- **Behaviour:**
  - Ranked queue per game; matchmaking pairs within a widening rating window.
  - Rating change shown on the result screen ("+18").
  - Private rooms are casual (no rating change).
- **Chess:** the rating sits on the player card and leaderboard. Ranked chess needs a time control and enforces abort rules.

### 3.4 Spectators (P1)

> Part 2 replaces this section: spectators come in phase S2, for all five games, and can chat and talk (sections 12.7, 13 and 20).

`supportedFeatures.spectators` already exists as a flag. Spectators get public state only and a read-only shell with no chat while the game is running. Chess and Draw & Guess are the games people will want to watch.

---

## 4. Game designs

Each game gets:
- an engine with unit tests, and random-playout tests (every game finishes and keeps its rules intact);
- a repository and migration;
- socket bindings;
- a client module;
- integration tests (N players over sockets, reconnect, forfeit, rematch);
- a browser E2E run, including the phone layout check.

### 4.1 Bingo (2–5): done

Live scoreboard, results, rematch with a rotating first caller, and stats are complete (PR #4). Phase 0 moves it onto `GameShell` and `Scoreboard` without changing behaviour. Score label: **Most lines**.

### 4.2 Ludo (2–4)

**Rules (defaults; options are for the host):**
- **Board and tokens:** 4 tokens per player on the classic cross-shaped track. Seats get colours in turn order; in 2-player games, players sit opposite each other.
- **Turn:** roll one die (on the server), then move one token.
  - A **6** brings a token out of base and gives another roll.
  - **Three 6s in a row** end the turn with no move. This is an option, on by default.
- **Captures:** landing on an opponent's token sends it to base and gives a bonus roll (option, on by default). Star and start squares are **safe** (no captures).
- **Home stretch:** a token finishes only on an exact roll (option: "Overshoot bounces").
- **No legal move:** the turn passes automatically. **Only one legal move:** played automatically after 600 ms, so the player still sees it.
- **Ending:** a player who gets all 4 tokens home finishes. The game continues until only one player is left (full rankings), or ends at the first finisher (option "Quick game").
- **Timer:** 30 s per action (roll or move). On timeout the server rolls, then moves the most advanced token that can move. Missing 3 turns in a row counts as a forfeit.

**State:**
- Public: token positions, dice result, turn, phase (`ROLL` or `MOVE`), legal moves for the current player, finish order, number of 6s in a row.
- Private: none. Ludo has no hidden information.

**Actions:** `ROLL`, `MOVE {tokenId}`, plus system `TIMEOUT`.

**Score:** captures. Score label: **Most captures**. Ranking is the finish order.

**Live scoreboard:** finish position, tokens home ●●○○, tokens out, captures, a die showing the last roll, the current turn.

### 4.3 Connect Square / Dots and Boxes (2–4)

**Rules:**
- **Grid:** 3×3 to 7×7 boxes. The default is 4×4 for 2 players and 5×5 for 3–4.
- **Turn:** draw one line between two neighbouring dots. Completing one or two boxes scores them and gives another turn.
- **Ending:** the game ends when every line is drawn. The most boxes wins; ties share the place.
- **Timer:** 30 s per turn. On timeout the server draws a random line that does not give away a box, if one exists. Missing 3 turns in a row counts as a forfeit; a forfeited player's boxes stay on the board.
- **First player:** rotates with `matchNumber`.

**State:**
- Public: drawn lines (who drew each), box owners, turn, boxes completed this turn (the "chain" count).
- Private: none.

**Actions:** `DRAW_LINE {orientation, row, col}`.

**Score:** boxes. Score label: **Most boxes**.

**Live scoreboard:** boxes, share of the board (a %), chain-streak badge, whose turn.

### 4.4 Draw & Guess (3–10)

**Rules (defaults):**
- **Rounds:** 3 rounds (options 2–5); in each round every player draws once, in seat order.
- **Choosing a word:** the drawer gets 3 words to pick from (15 s; auto-pick on timeout). Draw time is 80 s (options 60/80/100/120).
- **Hints:** letters are revealed at 50% and 75% of the time (option: hints off). The mask shows the letter count, e.g. `_ _ _ _ _   _ _ _`.
- **Guessing:**
  - Guesses are game actions. Matching ignores case, accents and extra spaces.
  - A correct guess is never shown to anyone; it appears as "✓ Ana guessed it".
  - A guess one letter off shows "So close!" to the guesser only.
  - Players who have guessed can chat only with other guessers and the drawer.
- **Points:**
  - Guessers score 100–500, by time remaining, with a bonus for order (1st +50, 2nd +25).
  - The drawer scores 60 for each correct guesser, capped at 400.
- **Ending a turn early:** the turn ends when everyone has guessed or the drawer leaves. A drawer who drops out is skipped, and the turn's points stand.
- **Game end:** after the last round, or when fewer than 2 active players remain.
- **Words:** an original, family-friendly English list (about 1,500 words in easy/medium/hard; the list is ours, not copied). Custom word lists for private rooms come in P2.
- **Moderation:** the host can kick; "Report drawing" goes to the existing report flow (P1). Platform text chat is turned off during rounds (`chat: false`). The game's guess feed replaces it, so the word can't leak through chat.

**State:**
- Public: phase (`CHOOSING`, `DRAWING`, `REVEAL`, `FINISHED`), drawer, word mask, hints, timer, round x/y, scores, who has guessed, guess feed (filtered for each viewer).
- Private: the word and the word choices (drawer only); a "close" flag (guesser only).
- **Strokes:** not part of game state. They go over the relay (section 3.2).

**Score:** points. Score label: **Highest score**.

**Live scoreboard:** points, ✓ guessed this turn, ✏️ drawer, Offline.

### 4.5 Chess (2)

**Rules:**
- **Engine:** full FIDE rules through **chess.js** (BSD licence) on the server, and on the client for highlighting legal moves.
- **Results:**
  - checkmate;
  - stalemate;
  - threefold repetition and the 50-move rule (claimed automatically);
  - insufficient material;
  - resignation;
  - draw by agreement;
  - losing on time (if the opponent cannot possibly mate, it is a draw).
- **Time controls:** 1+0, 3+2, 5+0, 10+0 (default), 15+10, or "No clock" (casual, 5 min per move turn timer).
- **Clocks:** stored on the server as remaining ms plus the time the turn started. The deadline is when the flag falls, and clients count down locally from synced server time.
- **Colours:** random, or chosen by the host. A rematch swaps colours.
- **Abort and offers:**
  - If someone doesn't make their first move within 30 s, the game is aborted, with no result and no rating change.
  - Draw offers are limited to 1 per 10 moves.
  - Takebacks are allowed in casual games only, with the opponent's consent.

**State:**
- Public: FEN, SAN move list, clocks, result, pending offers, captured material.
- Private: none.

**Actions:** `MOVE {from, to, promotion?}`, `RESIGN`, `OFFER_DRAW`, `RESPOND_DRAW`, `REQUEST_TAKEBACK`, `RESPOND_TAKEBACK`, plus system `FLAG` and `ABORT`.

**Score:** `scoreLabel: null`; the rating replaces it once ranked play exists (section 3.3). History adds a PGN export.

**Player cards:** clock, captured pieces, material +N, rating.

---

## 5. UI/UX design

### 5.1 Visual language

**Base theme (unchanged):**
- Navy surfaces `#0b1020` / `#111831` / `#18213f`, lines `#263156`, ink `#e6e9f5`, muted `#8f98b8`.
- Brand indigo `#6366f1` → violet `#8b5cf6`.

**One accent per game** (game cards, headers, focus rings, result banner):

| Game | Accent | Mood |
|---|---|---|
| Bingo | Amber `#f59e0b` | Festive, glowing balls |
| Ludo | Rose `#f43f5e` | Bright, playful |
| Connect Square | Cyan `#06b6d4` | Clean, geometric |
| Draw & Guess | Fuchsia `#d946ef` | Creative, loud |
| Chess | Emerald `#10b981` | Calm, focused |

**Seat colours** (Ludo tokens, Squares boxes, Draw avatars rings):
- Seats 0–3: red `#ef4444` ▲, green `#22c55e` ●, yellow `#eab308` ■, blue `#3b82f6` ◆.
- Seats 4–9 (Draw only): violet, orange, teal, pink, lime, sky.
- **Each colour always comes with a shape or icon,** so nothing depends on colour alone (colour-blind safe).

**Chess board:**
- Default "Night" squares: light `#c9d3ea`, dark `#5a6a96`.
- Alternatives "Classic wood" and "High contrast".
- Original SVG piece set, drawn in-house.

**Type, spacing and motion:**
- Inter for everything. Tabular numerals for clocks and scores. Black weight (900) for titles and big moments ("BINGO!", "Checkmate").
- Radii: cards `2xl`, controls `xl`, chips `full`. 8 px spacing grid.
- Motion: 150 ms for presses, 250 ms for moves and token hops, 400–600 ms for celebrations. Everything respects `prefers-reduced-motion` (moves snap, confetti is off).

**Art:** all original. Flat shapes with soft gradients, consistent with the Bingo screens already live. No artwork, names or layouts taken from existing commercial games.

### 5.2 Information architecture

> Part 2 adds Chats and calls to this structure (section 11).

```
Play (dashboard) ──► Game sheet ──► Quick match (queue)  ──► Session ──► Result ──► Rematch / Lobby
                                 ├─► Create private room ──► Room lobby ──► Session
                                 └─► Join with code
Friends · Ranks (leaderboards, tab per game) · History (filter per game) · Profile (tab per game)
```

**Dashboard (Play):**
- "Continue" banner when the player has an active session.
- Grid of the 5 game cards: art, name, player-count chip, players online now, and Play / Create room buttons.
- "Friends online" row with invite shortcuts.
- Recent matches.

**Game sheet** (bottom sheet on phones, modal on desktop):
- rules in 3 bullets plus "Full rules";
- player-count selector (only valid counts; chess hides it);
- mode: Quick match, Private room, or Ranked (P1);
- your stats for this game;
- the top 3 of the leaderboard.

**Room lobby (generic):**
- Seats show the seat label (colour or side), avatar, Ready state and the host crown.
- The host's settings card comes from the game's `RoomSettings`.
- Also: invite friends, room code (copy and share), chat, the call bar, and a start button that explains why it's disabled ("Waiting for 1 more player").

**Leaderboards, history, profile:** a game switcher (segmented control) at the top. Profile stat tiles use the game's `scoreLabel`; ratings appear after P1.

### 5.3 Session shell (`GameShell`)

**Desktop (≥1024 px):**
```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Header: ◀ Leave   GAME NAME · status line ("Ana's turn — roll")    ⏱ 0:24  ⋯ │
├───────────────────────────────────────────────┬──────────────────────────────┤
│                                               │  SCOREBOARD ● LIVE           │
│                                               │  1 ▲ Ana     ●●○○  2 caps ⏳ │
│                  BOARD                        │  2 ● Ben     ●○○○  0 caps    │
│         (square, max 720 px, centred)         │  3 ■ Cat ⚠ Offline           │
│                                               ├──────────────────────────────┤
│                                               │  FEED  (moves / guesses)     │
│                                               ├──────────────────────────────┤
│   Action bar: [ Roll ]  [ Resign ] [ Offer ]  │  CHAT  ·  🎧 Call            │
└───────────────────────────────────────────────┴──────────────────────────────┘
```

**Phone (<768 px):**
```
┌──────────────────────────────┐
│ ◀  LUDO · Ana's turn   ⏱ 24 │  ← status bar (sticky)
│ [1▲Ana ●●○○][2●Ben ●○○○] → │  ← scoreboard strip (scrolls sideways inside itself)
│                              │
│         BOARD (full width)   │
│                              │
│ ┌──────────────────────────┐ │
│ │        [  ROLL  ]        │ │  ← action bar in the thumb zone, 56 px tall
│ └──────────────────────────┘ │
│  Feed · Chat · Call   ▲      │  ← bottom sheet: drag up for feed, chat and call
└──────────────────────────────┘
```

**Shell rules:**
- The status line always answers "whose turn, and what to do now", in under 6 words.
- My turn: the board edge glows in the game accent, the action bar comes alive, and a chime plays (if on).
- Waiting: the actions dim, and the status line shows whose turn it is and their timer.
- Offline players: a red dot and an "Offline" badge (already live for Bingo). Their timer keeps running.
- **Result screen:** a winner banner, rankings, a game-specific summary ("Lasted 6:12 · 31 moves"), the player's record card, rating change (P1), and Rematch / Decline / Back to room.

### 5.4 Per-game screens

**Bingo:**
- Already designed and live.
- Moves onto the shell: status line, scoreboard primitive, the called-numbers rail as its feed.

**Ludo:**
- **Board:** square SVG, with seat colours in four corner bases around the cross-shaped track.
  - The viewer's base is always rotated to the bottom-left, so you play "from your side".
  - Safe squares show a star; home columns are tinted.
- **Dice:** a large die in the action bar that tumbles for about 500 ms, then lands on the server's value. "Roll" is the only action in the `ROLL` phase.
- **Moving:**
  - Movable tokens pulse and show a ghost of where they would land.
  - Tapping a token moves it.
  - Tokens hop square by square (60 ms per square). Two tokens on one square show a "×2" chip.
- **Captures:** a short shake, then the token flies home with a "Captured!" toast for both players.
- **Phone:**
  - The board fills the width; tokens have 44 px tap targets, even when they overlap (tapping a stack opens a picker).
  - The die and Roll sit at the bottom.
- **Keyboard:** Space rolls, 1–4 pick a token, Enter confirms.

**Connect Square:**
- **Board:** dots on a grid sized to the screen (max 7×7 boxes).
  - Drawn lines take the drawer's seat colour; owned boxes fill with that colour at 35% plus the owner's shape icon.
- **Mouse:** hovering a line shows a preview; clicking draws it.
- **Touch:** the hit area is the whole triangle between the line and the box centres, so lines are easy to hit.
  - The first tap highlights and the second confirms. This is on by default for 6×6 and larger, and toggleable.
- **Chains:** completing a box pops it (scale-in) and shows a "+1 · go again" chip. A chain counter shows "Chain ×3".
- **Phone:** at 7×7, pinch to zoom and double-tap to reset.
- **Keyboard:** arrow keys move between lines, Enter draws.

**Draw & Guess:**
- **Drawer layout:** the canvas (4:3, scaled to fit) and the word at the top ("Draw: GIRAFFE").
  - Toolbar: 12 colours, 3 brush sizes, eraser, fill, undo, clear.
  - Phone: the toolbar is a bottom row, and two fingers pan or zoom instead of drawing.
- **Guesser layout:** the same canvas (read-only), with the word mask and hints at the top.
  - Guess input pinned at the bottom with the keyboard open. The feed sits above it on phones and beside the canvas on desktop.
- **Choosing:** 3 big word cards with difficulty dots and a 15 s countdown ring.
- **Reveal (5 s):** "The word was GIRAFFE", with each player's points for the turn counting up.
- **Feed styles:**
  - ✓ in green for correct guesses;
  - "So close!" in amber, visible to that guesser only;
  - grey for other guesses.
- **End of game:** a podium for the top 3, plus a gallery of every drawing with its word. Each drawing can be saved as a PNG.

**Chess:**
- **Board:** your side at the bottom (flip button).
  - Interaction: drag-and-drop, or tap a piece, then tap a target.
  - Legal targets show dots, captures show rings, and the last move and check are highlighted.
  - Promotion opens a picker over the target square.
- **Player cards:** above and below the board, each with avatar, name, rating, captured pieces with material "+2", and a clock.
  - The active clock is bright and ticking. Under 10 s it turns red, with an optional tick sound.
- **Move list:** SAN pairs. Desktop: a side rail where clicking a move shows that position (read-only, with a "Back to live" button). Phone: a horizontal scroller under the board.
- **Actions:** Resign (asks to confirm), Offer draw, Takeback (casual only). Offers show as a banner with Accept/Decline.
- **Keyboard:** typing moves in algebraic notation ("Nf3") as well as clicking.

### 5.5 Accessibility and quality bar

- **Contrast:** WCAG 2.2 AA. Text 4.5:1, board pieces and markers 3:1 against their squares.
- **Touch targets:** at least 44×44 px. No action depends on hover.
- **Colour:** never the only cue. Seat shapes, text labels, and patterns for owned boxes.
- **Screen readers:** an `aria-live` region announces each turn ("Ben rolled 6 and moved token 2 to square 14", "Ana played knight to f3, check"). Boards are labelled grids.
- **Keyboard:** full keyboard play in all five games (section 5.4). Visible focus rings in the game accent.
- **Motion:** reduced-motion mode snaps all movement. Celebrations are optional.
- **Feedback on actions:**
  - Actions show a pending state (≤150 ms) until the server confirms.
  - A rejected move snaps back and shows a short reason ("Not your turn").
  - No optimistic changes to game results.
- **Connection:** a reconnect banner ("Reconnecting… your turn is held"). The state syncs again silently afterwards (already built).
- **Performance:**
  - Session view first load under 200 KB gzip per game (lazy modules).
  - 60 fps animations on a mid-range phone.
  - Drawing latency under 150 ms between players in the same region.

---

## 6. Roadmap

Built in the order of how much new each game asks of the SDK. Each phase is its own branch and PR, and ships to production after the full test suite passes.

| Phase | Scope | Size | Depends on |
|---|---|---|---|
| **0 — Platform for 5 games** | Catalog and game sheet, `RoomSettings`, seat labels, `GameShell`, `Scoreboard`, `TurnTimer`, turn alerts, sound manager, lazy modules; move Bingo onto the shell | M | PR #4 merged |
| **1 — Connect Square** | Engine, chaining, timeout fallback, board UI (touch confirm, zoom), tests | S–M | Phase 0 |
| **2 — Ludo** | Engine (dice, captures, safe squares, finish order), animations, rotated board, tests | M | Phase 0 |
| **3 — Chess** | chess.js integration, server clocks and time sync, offers, PGN, board UI, tests | M–L | Phase 0 |
| **4 — Draw & Guess** | SDK relay (section 3.2), word list, rounds, scoring, guess filtering, canvas tools, gallery, 10-player load test | L | Phases 0 and 3.2 |
| **5 — P1** | OpenSkill ratings and ranked queues (all games), rating changes on results, spectators (chess and draw), report drawing | M–L | Games live |
| **6 — P2** | Achievements, tournaments (Swiss for chess, brackets for the others), custom word lists, chess premoves and analysis | L | P1 |

**Part 2 has its own roadmap (section 22).** Its phases S1–S5 come before phases 5 and 6 above, and S2 takes over the spectator work.

**Definition of done for each game:**
- Rules unit tests, plus random-playout invariants.
- Socket integration tests: full game, reconnect, forfeit, timeout and rematch, with 2 and the maximum number of players.
- Browser E2E at desktop and 390 px phone sizes, with no horizontal overflow and no console errors.
- Its live scoreboard and record card.
- Its leaderboard tab.
- Docs updated (DECISIONS, PROGRESS, TEST_REPORT).
- Deployment verified in production.

---

## 7. Decisions (agreed 2026-12-21)

1. **Build order:** Connect Square → Ludo → Chess → Draw & Guess.
2. **Chess rules:** chess.js (BSD licence), on the server and the client.
3. **Ratings:** one OpenSkill rating per game, for all five games (P1).
4. **Draw & Guess words:** English only, family-friendly, at launch.
5. **Ludo default:** full rankings, with "Quick game" as a host option.
6. **Brand:** the visible name is **PlayBits**. Internal package names (`@bitlobby/*`) stay as they are.

## 8. Phase 0 notes (as built)

- **Already existed:** the room-settings slot (`ClientGameModule.ConfigFields`) and the per-game accent.
- **Deferred to the game that first needs them,** so no unused hooks ship: seat labels (Ludo) and hiding the score label (Chess).
- **The shell reaches games through their props.** The platform passes `GameShell` as `GameSessionViewProps.Shell`, because game modules may import only `shared` and `infrastructure`. The pure pieces a game imports itself live in `shared`: scoreboard, turn timer, sounds, preferences, server time.

---

# Part 2: Social calls, group chat and continuous play

**Status:** approved on 2026-12-22 with the recommended answers in section 23. Phase S1 (independent calls) is built; S2 and later are not started.

Part 1 (sections 1–8) covers the five games. Part 2 turns PlayBits into a place where friends chat, call and play in one continuous hangout. The rule behind everything below: **a game ending never ends a call, and a call ending never ends a game.**

## 9. Where we start from

What the code does today, and what has to change:

| Area | Today | Change needed |
|---|---|---|
| Calls | A call belongs to a `GameRoom` (LiveKit room `bitlobby-room-<roomId>`). Leaving the room removes you from its call. | The call becomes its own entity with its own members, invitations and lifetime. |
| Call presence | Browsers announce themselves over the socket; the list is kept in memory. | Saved participants, checked regularly against LiveKit's own list. |
| Games | A session starts for **every** member of a room, picked for one game. | A session starts for the people who accepted a proposal. The others can watch. |
| Spectators | `supportedFeatures.spectators` is `false` for all five games. Non-players get `NOT_A_PARTICIPANT`. | A separate spectator membership with public state only. |
| Next game | Rematch: every room member votes, same game only. One decline sends everyone to the lobby. | Anyone proposes any game. A decline affects only that person. |
| Invitations | `GameInvitation`: a friend is invited to a room lobby, for 15 minutes. | Stays for room lobbies. New, separate invitations for calls and for proposed games. |
| Chat | 500-character text messages per room, last 50 loaded. | Conversations: direct and group, with history, replies, reactions, read state and media. |
| Online status | Sent to friends only. A player counts as "connected" if any tab is open. | Also visible to people who share a group, plus "in call" and "away from the game". |
| Blocking, reporting | Not built. | Blocking ships with the first phase, reporting with chat. |
| File storage | None. | Object storage, needed only for the media phase. |

**What we keep:** the session runtime, all five engines, LiveKit, the floating call panel with its per-person volume, room lobbies, join codes and quick match. An existing piece makes game starts cheap to build: matchmaking already creates a ready-made room for a chosen set of users and starts it (`createMatchmade`, then `start(roomId, null)`). Proposals use the same path.

## 10. Core model: seven separate lifecycles

| Concept | Entity | Begins | Ends | Does **not** depend on |
|---|---|---|---|---|
| Chat group | `Conversation` | Someone creates it | The owner deletes it | Any call or game |
| Call session | `CallSession` | Someone starts a call | The last person leaves | Any group or game |
| Call invitation | `CallInvitation` | A participant invites a friend | Accepted, declined, cancelled, or the call ends | Group membership |
| Game invitation | `GameProposal` + one response per person | Someone proposes a game | Started, cancelled or expired | Being in a call |
| Game session | `GameSession` (exists) | A proposal, room or quick match starts it | The engine finishes it | The call |
| Player membership | `GamePlayer` (exists) | The game starts with you in a seat | The game ends or you forfeit | The call |
| Spectator membership | `SessionSpectator` | You choose Watch | You stop watching, or lose access | Being a player |

They refer to each other through optional links, never through shared status fields:

```mermaid
erDiagram
  Conversation ||--o{ ConversationMember : has
  Conversation ||--o{ Message : has
  Conversation |o--o{ CallSession : "may host"
  Conversation |o--o{ GameProposal : "may host"
  CallSession ||--o{ CallParticipant : has
  CallSession ||--o{ CallInvitation : has
  CallSession |o--o{ GameProposal : "may host"
  GameProposal ||--o{ GameProposalResponse : has
  GameProposal |o--o| GameSession : "starts"
  GameSession ||--o{ GamePlayer : has
  GameSession ||--o{ SessionSpectator : has
```

**What each event does, and does not do:**

| Event | Group | Call | Game |
|---|---|---|---|
| Game finishes | Result posted | **Continues** | Ends |
| Player leaves the call | – | Continues for the others | **Continues, they still play** |
| Player loses the game connection | – | **Continues if their call is up** | Their turn timer keeps running (as today) |
| Player forfeits | – | They stay in the call | Engine handles the forfeit; they may watch |
| Last person leaves the call | "Call ended" posted | Ends | Continues if still running |
| Member leaves the group | They lose the chat | They stay in the current call | They keep their seat |
| Member is removed from the group | They lose the chat | Removed, if the call belongs to that group | They keep their seat; spectators lose access |

**Limits (constants, easy to change):**

| Limit | Value |
|---|---|
| Members per group | 50 |
| People per call | 16 |
| Spectators per game | 20 |
| Open proposals per call or group | 1 |
| Running games per call or group | 1 |
| Calls or games per person | 1 of each at a time (already true for games) |

## 11. Navigation

```
Phone tab bar and desktop top nav:   Play · Chats · Friends · Ranks · History

/                     Play: catalog, continue banner, live calls and games you can join
/chats                Chats: conversation list, tabs All | Groups | Calls
/chats/:id            One conversation (direct or group)
/chats/:id/info       Members, media, notifications, permissions
/calls/:id            Full call screen
/play/:sessionId      Game, as player or spectator (same address for both)
/rooms/:roomId        Room lobby (unchanged)
```

- **Chats** is a main tab with an unread badge. Five tabs fit a 360 px phone at 72 px each.
- **A call is not a tab.** While you are in one, it follows you everywhere: full screen on `/calls/:id`, the existing floating panel on every other page.
- **Room lobbies stay** for public rooms, join codes and quick match with strangers.

**Entry points:**

| From | You can |
|---|---|
| Friends list | Message · Voice call · Video call · Invite to current call |
| Chats | New message · New group · New call (pick friends) |
| Conversation | Voice call · Video call · Start game · Invite friends |
| Call | Start game · Invite · Chat |
| Game catalog | "Play with a group" or "Play with this call", next to Quick match and Create room |

## 12. Screens

Wireframes show structure, not final styling. They use the existing theme, and each game's accent colour.

### 12.1 Chats, desktop (1024 px and wider)

```
+----------------------+----------------------------------------------+------------------------+
| Chats          [ + ] | (FN) Friday Night      [Voice][Video][Play]  | ABOUT                  |
| [ Search           ] | 7 members, 5 online                    [i]   | Friday Night           |
| All | Groups | Calls +----------------------------------------------+ Games every Friday     |
+----------------------+ LIVE CALL  Ana, Ben, Cat +2     [Join call]  +------------------------+
| (FN) Friday Night  3 | GAME  Ludo, 3 playing, 2 watching   [Watch]  | MEMBERS 7   [Invite]   |
|  Ana: who's in?  now +----------------------------------------------+ o Ana   Owner   call   |
|  * call  * game      |                --- Today ---                 | o Ben   Admin   call   |
| (B) Ben              | Ana  who's up for a game?             20:01  | o Cat           game   |
|  You: gg       19:40 |  | Ben, replying to Ana               20:02  | . Dev        offline   |
| (SQ) Squad           |  | me, give me 5 min            [+1] 3       +------------------------+
|  Cat sent a photo    |  +- GAME INVITE -----------------------+     | MEDIA    [ ] [ ] [ ]   |
|                      |  | Draw & Guess, from Ana              |     +------------------------+
|                      |  | Playing 4 of 10   Watching 1        |     | NOTIFICATIONS          |
|                      |  | [ Play ]  [ Watch ]  [ Not now ]    |     | ( ) All                |
|                      |  +-------------------------------------+     | (o) Mentions           |
|                      | Cat is typing...                             | ( ) Muted              |
|                      +----------------------------------------------+------------------------+
|                      | [ + ]  [ Message Friday Night    ]   [Send]  | [Leave group]          |
+----------------------+----------------------------------------------+------------------------+
```

- Between 768 and 1023 px: two columns, and the About column becomes a side sheet.
- The live bar under the header appears only when there is a call or a game. It shows both on separate lines, because they are separate things.

### 12.2 Chats, phone

```
List                            Group conversation              Direct conversation
+----------------------------+  +----------------------------+  +----------------------------+
| Chats                  [+] |  | <  (FN) Friday Night   [i] |  | <  (B) Ben             [i] |
| [ Search                 ] |  |    7 members, 5 online     |  |    Online                  |
| All | Groups | Calls       |  | [Voice] [Video] [Play]     |  | [Voice] [Video] [Play]     |
+----------------------------+  +----------------------------+  +----------------------------+
| (FN) Friday Night     now  |  | CALL 5 people  [Join call] |  |        --- Today ---       |
|  Ana: who's in?        (3) |  | GAME Ludo 3+2    [Watch]   |  | Good game earlier          |
|  * In call 5   * Ludo      |  +----------------------------+  |                      19:38 |
+----------------------------+  | Ana                        |  |                   gg       |
| (B) Ben              19:40 |  | who's up for a game?       |  |          Seen        19:40 |
|  You: gg              Seen |  |  +- GAME INVITE --------+  |  |                            |
+----------------------------+  |  | Draw & Guess         |  |  | +- CALL ----------------+  |
| (SQ) Squad             Tue |  |  | 4 of 10, 1 watching  |  |  | | Voice call, 42 min    |  |
|  Cat sent a photo          |  |  | [Play][Watch][Later] |  |  | +-----------------------+  |
+----------------------------+  |  +----------------------+  |  |                            |
|                            |  | Cat is typing...           |  | Ben is typing...           |
+----------------------------+  +----------------------------+  +----------------------------+
| Play Chats Friends Rnk His |  | [+] [ Message       ] [>]  |  | [+] [ Message       ] [>]  |
+----------------------------+  +----------------------------+  +----------------------------+
```

- **Press and hold** a message (or hover on desktop): React, Reply, Copy, Edit, Delete, Report. Swipe right to reply.
- **Delivery status:** Sending, Sent, Delivered and Seen on your own messages in direct chats. In groups: "Seen by 4", tap for names. A failed message stays in place with "Not sent. Retry".
- In a conversation the tab bar is hidden, so the message box sits above the keyboard.

### 12.3 Create and manage a group

```
1. Pick people                  2. Details                      Group info (admin view)
+----------------------------+  +----------------------------+  +----------------------------+
| <  New group         Next  |  | <  New group       Create  |  | <  Friday Night      Edit  |
| [ Search friends         ] |  |                            |  |        ( FN )              |
| (Ana x) (Ben x) (Cat x)    |  |        ( photo )           |  |  Games every Friday        |
+----------------------------+  | Name                       |  | [Voice][Video][Play][Mute] |
| [x] Ana            online  |  | [ Friday Night           ] |  +----------------------------+
| [x] Ben            online  |  | Description (optional)     |  | Members 7         [Invite] |
| [x] Cat            in game |  | [ Games every Friday     ] |  | Ana  Owner                 |
| [ ] Dev            offline |  |                            |  | Ben  Admin             ... |
| [ ] Eli            online  |  | 3 people will be added     |  | Cat                    ... |
|                            |  |                            |  +----------------------------+
| 3 selected, up to 49       |  |                            |  | Who can invite: Everyone > |
|                            |  |                            |  | [Leave]    [Delete group]  |
+----------------------------+  +----------------------------+  +----------------------------+
```

| Action | Owner | Admin | Member |
|---|---|---|---|
| Send messages, start calls and games, leave | Yes | Yes | Yes |
| Invite people | Yes | Yes | Only if "Who can invite" is Everyone (default) |
| Change name, photo, description, permissions | Yes | Yes | No |
| Remove members, delete anyone's message | Yes | Yes, not the owner or other admins | No |
| Make or remove admins, transfer ownership, delete the group | Yes | No | No |

- **Adding a friend** puts them in the group at once, with a notification and a Leave option. **Someone who is not your friend** gets a request they must accept.
- **When the owner leaves,** they choose a new owner. If they don't, the longest-serving admin takes over, then the longest-serving member.
- **New members see messages from when they joined.** Older history stays private to those who were there.

### 12.4 Call screens

```
Incoming (45 s ring)            Full call, phone                Only one person left
+----------------------------+  +----------------------------+  +----------------------------+
|                            |  | v  Friday Night   12:04    |  | v  Friday Night   48:10    |
|          ( A )             |  +-------------+--------------+  |                            |
|          Ana               |  |    Ana      |    Ben       |  |          ( You )           |
|  Video call, Friday Night  |  |   video     |   (B)        |  |                            |
|  Ben and Cat are in        |  |   speaking  |   mic off    |  | Waiting for friends        |
|                            |  +-------------+--------------+  | to join                    |
|                            |  |    Cat      |    You       |  |                            |
|                            |  | (C)         |   video      |  | The call stays open until  |
|                            |  | reconnecting|              |  | you leave.                 |
|                            |  +-------------+--------------+  |                            |
| [ ] Join with camera       |  | [ Start game ]  [ Invite ] |  | [ Invite friends ]         |
|                            |  | Mic   Cam   Chat   More    |  | Ben    online     [Invite] |
| [ Decline ]     [ Join ]   |  |        [ Leave ]           |  | Mic   Cam      [ Leave ]   |
+----------------------------+  +----------------------------+  +----------------------------+
```

```
Full call, desktop
+----------------------------------------------------------------+---------------------------+
| Friday Night   12:04   5 people                       [Shrink] | People 5 | Chat | Games   |
+--------------------+--------------------+----------------------+---------------------------+
|        Ana         |        Ben         |        Cat           | Ana  Host        speaking |
|       video        |       (B)          |   (C) reconnecting   | Ben              mic off  |
+--------------------+--------------------+----------------------+ Cat          reconnecting |
|        Dev         |        You         |  + Invite a friend   | Dev                       |
|       video        |       video        |                      | You                       |
+--------------------+--------------------+----------------------+ --- Invited ---           |
| NOW: no game.  [ Start game ]                                  | Eli  ringing     [Cancel] |
+----------------------------------------------------------------+---------------------------+
| [Mic] [Cam] [Screen] [Invite] [Start game]             [Leave] | [ Invite friends ]        |
+----------------------------------------------------------------+---------------------------+
```

- **Voice or video:** the same call. "Voice" starts with the camera off, "Video" asks to turn yours on. Anyone can turn a camera on later.
- **Joining always shows a choice,** and the camera preview is visible only to you. Your camera never turns on by itself.
- **Per-person status:** Connected, Speaking, Mic off, Reconnecting, Playing, Watching.
- **More than 9 people:** up to 9 tiles per page, speakers first.
- **While you play or browse,** the call shrinks to the existing floating panel. Drag, resize, volumes and minimize work as they do now.

### 12.5 In-call invitations

```
+----------------------------------------+
| Invite to this call            5 of 16 |
| [ Search friends                     ] |
| IN THIS GROUP                          |
|  Eli    online               [ Ring ]  |
|  Fay    in another call      [ Ring ]  |
| OTHER FRIENDS                          |
|  Gus    online               [ Ring ]  |
|  Hal    offline            [ Notify ]  |
| Gus can join this call but won't see   |
| the Friday Night chat.                 |
| Who can invite: Everyone in the call > |
+----------------------------------------+
```

- The host can limit inviting to "Only me" or lock the call.
- Ringing stops after 45 s and becomes a missed call. The invitation still lets that person join while the call is live.
- After a decline, the same person can be rung again after 60 s, at most three times per call.
- **A guest in a group call gets the call, not the group's chat.** They see "Voice only. Ask to join the group to chat". Someone allowed to invite can add them in one tap.
- **A call without a group** (friends picked by hand) offers "Make this a group" in its Chat tab.

### 12.6 Start a game

```
1. Pick a game                  2. Pick people                  3. Waiting (everyone sees it)
+----------------------------+  +----------------------------+  +----------------------------+
| Start a game      5 in call|  | <  Ludo            2 to 4  |  | Ana wants to play Ludo     |
| Bingo          2-5    Good |  | PLAYERS 3 of 4             |  | Playing 3 of 4             |
| Ludo           2-4    Good |  |  [x] You                   |  |  Ana   ready               |
| Connect Square 2-4    Good |  |  [x] Ben                   |  |  Ben   ready               |
| Draw & Guess   3-10   Good |  |  [x] Cat                   |  |  Cat   deciding            |
| Chess          2      Good |  | WATCHING 2 of 20           |  |  Open slot         [Take]  |
|                            |  |  [ ] Dev                   |  | Watching 2                 |
| Alone in the call:         |  |  [ ] Eli                   |  |  Dev, Eli                  |
| "Ludo needs 2 players.     |  | Rules: full rankings     > |  |                            |
|  Invite 1 more."           |  |                            |  | [Play] [Watch] [Not now]   |
| [ Invite friends ]         |  | [ Send invitation ]        |  | Ana: [Start now] [Cancel]  |
+----------------------------+  +----------------------------+  +----------------------------+
```

- **Step 1** lists every game. One that lacks players stays visible, saying how many more it needs, with Invite friends beside it. One that can't seat everybody says "2 will watch".
- **Step 2** picks people for you: whoever played last, then those in the call longest. Someone in another game shows "In another game" and can't be picked. "Rules" opens the game's existing settings fields.
- **Step 3** is a card over the call, not a new page. Nobody is moved until the game starts.

### 12.7 Playing and watching during a call

```
Player, phone                   Spectator, phone                Call participant, not watching
+----------------------------+  +----------------------------+  +----------------------------+
| <  LUDO  Your turn    0:24 |  | <  LUDO  Ana's turn   0:24 |  | v  Friday Night   31:20    |
| [1 Ana 2/4][2 Ben 1/4] >   |  | WATCHING, 2 of you         |  | +- LUDO, LIVE -----------+ |
|                            |  | [1 Ana 2/4][2 Ben 1/4] >   |  | | Ana, Ben, Cat          | |
|          BOARD             |  |                            |  | | Ana's turn, 2 watching | |
|                            |  |       BOARD (view only)    |  | | [ Watch ]              | |
|        [ ROLL ]            |  |                            |  | +------------------------+ |
| +- Call 5 --- Mic -- [^] -+|  | [ Play next game ]         |  |   Ana         Ben          |
| Feed | Chat | Call         |  | [ Stop watching ]          |  |   Dev         You          |
|                            |  | +- Call 5 --- Mic -- [^] -+|  | Mic   Cam   Chat  [Leave]  |
+----------------------------+  +----------------------------+  +----------------------------+
```

- **Compact game status:** the "LIVE" card on the call screen, one line in the floating panel, and the live bar in the group. For a player it reads **Return to game**, and "Your turn" in the game's accent when it is.
- **Phone calls during play:** a 44 px strip above the tabs, not a panel over the board. The Call tab opens the people list.
- **Leaving the call while playing** asks: "Leave the call only" (default) or "Leave the call and forfeit". Leaving the game never leaves the call.

### 12.8 After the game

```
+------------------------------------------------------------+
|                       BEN WINS!                            |
|  1  Ben    4 home   3 captures                             |
|  2  Ana    2 home   5 captures                             |
|  3  Cat    1 home   0 captures              Lasted 14:02   |
|  Your record: 12 played, 5 won, most captures 7            |
+------------------------------------------------------------+
|  [ Play again ]            [ Choose another game ]         |
|  [ Invite more friends ]   [ Continue hanging out ]        |
+------------------------------------------------------------+
|  Call: Ana, Ben, Cat, Dev, Eli are here                    |
+------------------------------------------------------------+

When someone proposes, the buttons are replaced for everyone:
+------------------------------------------------------------+
|  Dev wants to play Chess      Playing 1 of 2               |
|  [ Play ]     [ Watch ]     [ Not now ]            1:42    |
+------------------------------------------------------------+
```

- **Players and spectators see the same screen.** Spectators have no record line.
- **Play again** proposes the same game and rules, with the same players picked. It starts as soon as they all accept, so it is as quick as today's rematch.
- **Choose another game** opens 12.6 at step 1. **Anyone in the call** can use it, spectators included.
- **Continue hanging out** closes the result for you and shows the call. Nobody else is moved.
- **If nobody acts for 60 s,** the result shrinks to a "Ludo finished, Ben won" chip and the call takes the screen. A declined or expired proposal does the same.
- **Not in a call?** The screen is the same, and the last button reads "Back to chat" or "Back to Play".

## 13. User journeys

**From an active call**
1. Tap Start game, choose a game, check the players, send.
2. Everyone in the call gets the card and answers Play, Watch or Not now.
3. The game starts 3 s after every chosen player has accepted. The proposer can also press Start now once the minimum is reached.
4. Players and spectators go to the game. Everyone else stays on the call screen and sees the LIVE card.
5. The result screen appears, then the next proposal or back to the call.

**From a group chat**
1. Tap Play in the header, choose a game, send. An invite card appears in the chat, and members are notified according to their settings.
2. Slots go to whoever taps Play first. When it's full, Play becomes "Wait for a slot".
3. The proposer starts it once the minimum is reached. It starts by itself when all slots are filled.
4. **Members who ignore the card are not moved, not added and not counted.** They can still tap Watch later.
5. If the group has a live call, the invitation also shows inside that call. If it has none, the game runs without one, and Voice call is one tap away.
6. The card turns into the result when the game ends.

**Role changes**

| From → to | When | How |
|---|---|---|
| Undecided → player | Proposal open, slot free | Play |
| Undecided → waiting for a slot | Proposal open, all slots taken | Wait for a slot; offered in order when someone drops out |
| Player → spectator | Before the start | Change to Watch, no penalty |
| Player → spectator | During the game | Leave game counts as a forfeit (as today), then Watch is offered |
| Spectator → player | During the game | Depends on the game, see below |
| Spectator → player | After the game | "Play next game" adds you to the picked players of the next proposal |

**Spectating each game.** Engines fix their players at the start, so joining midway is only offered where it is fair:

| Game | Spectators see | Joining a running game |
|---|---|---|
| Bingo | Called numbers, whose turn, line counts. Boards stay hidden until the end. | Next game (boards are already dealt) |
| Ludo | The full board, dice and moves | Next game |
| Connect Square | The full board and scores | Next game |
| Draw & Guess | The canvas and the masked word, never the word itself. Can't guess. | **Yes, from the next round,** with 0 points, if fewer than 10 are playing |
| Chess | The board, clocks and moves. White at the bottom, can flip. | Next game |

## 14. State diagrams

### 14.1 Call session

```mermaid
stateDiagram-v2
  [*] --> Waiting: someone starts a call
  Waiting --> Active: second person connects
  Active --> Waiting: only one person remains
  Active --> Active: someone joins, leaves or is invited
  Waiting --> Grace: last person loses connection
  Active --> Grace: everyone loses connection
  Grace --> Waiting: one person returns within 60 s
  Grace --> Active: two or more return within 60 s
  Waiting --> Ended: last person taps Leave
  Grace --> Ended: 60 s with nobody connected
  Active --> Ended: host ends the call for everyone
  Ended --> [*]: history kept, media room deleted
```

- **There is no "game" state here,** on purpose.
- **Waiting has no time limit.** After 10 minutes alone, a quiet reminder offers to invite someone or turn off the camera. It never ends the call.
- `Waiting`, `Active` and `Grace` are worked out from who is connected. Only live or ended is stored.

### 14.2 Person in a call

```mermaid
stateDiagram-v2
  [*] --> Joining
  Joining --> Connected
  Joining --> Left: gave up or failed
  Connected --> Reconnecting: connection lost
  Reconnecting --> Connected: back within 60 s
  Reconnecting --> Left: 60 s passed
  Connected --> Left: taps Leave
  Connected --> Removed: host removes them
  Left --> Joining: rejoins while the call is live
  Removed --> [*]: needs a new invitation from the host
```

**Host.** The person who started the call is host. Only the host can remove people, lock the call, limit inviting, mute spectators or end it for everyone.
- When the host leaves, the role passes to the person connected longest, with a small notice. **The call continues.**
- When the host loses connection, the handover waits 60 s.
- A returning host doesn't take the role back.
- "End for everyone" is under More and asks to confirm. The red button is always just Leave.

### 14.3 Call invitation

```mermaid
stateDiagram-v2
  [*] --> Ringing
  Ringing --> Accepted: Join
  Ringing --> Declined: Decline
  Ringing --> Missed: 45 s
  Ringing --> Cancelled: inviter cancels
  Missed --> Accepted: joins while the call is live
  Missed --> Closed: call ends
  Ringing --> Closed: call ends
  Accepted --> [*]
  Declined --> [*]
  Cancelled --> [*]
  Closed --> [*]
```

### 14.4 Game proposal

```mermaid
stateDiagram-v2
  [*] --> Open: someone proposes a game
  Open --> Open: people answer or change their answer
  Open --> Starting: all chosen accept, or proposer starts with enough players
  Starting --> Started: game session created
  Starting --> Open: a player is no longer available
  Open --> Cancelled: proposer cancels
  Open --> Expired: 3 min in a call, 15 min in a chat
  Started --> [*]
  Cancelled --> [*]
  Expired --> [*]
```

- **Two proposals at the same moment:** the first wins. The second person sees "Ana just suggested Chess" with the card.
- **The proposer leaves:** the first person who accepted takes over. If nobody has accepted, the proposal is cancelled.
- **Checked again at the start:** enough players, each still allowed, none in another game. If someone isn't available, the card says who and stays open.

### 14.5 One person's answer

```mermaid
stateDiagram-v2
  [*] --> Invited
  Invited --> Playing: Play, slot free
  Invited --> WaitingForSlot: Play, slots full
  Invited --> Watching: Watch
  Invited --> Declined: Not now
  Playing --> Watching: changes their mind
  Playing --> Declined: changes their mind
  WaitingForSlot --> Playing: a slot opens and they confirm
  WaitingForSlot --> Watching: game starts without them
  Watching --> Playing: slot free before the start
  Declined --> Playing: changes their mind before the start
  Playing --> GamePlayer: game starts
  Watching --> SessionSpectator: game starts
```

### 14.6 One hangout, several games

```mermaid
stateDiagram-v2
  state "Call (stays live throughout)" as Call {
    [*] --> Hanging_out
    Hanging_out --> Proposing: anyone suggests a game
    Proposing --> Hanging_out: declined, cancelled or expired
    Proposing --> Game_running: enough players accept
    Game_running --> Showing_result: game finishes
    Showing_result --> Proposing: play again or another game
    Showing_result --> Hanging_out: continue hanging out, or 60 s
  }
```

This is what the interface shows, worked out from the call, the open proposal and the latest session. It is **not a stored status**, so no bug in a game can leave a call stuck.

## 15. Empty, loading, error and reconnect states

| Where | State | What the user sees |
|---|---|---|
| Chats | Empty | "No chats yet. Message a friend or create a group." New chat, New group |
| Chats | Loading | Skeleton rows. The cached list shows at once if there is one |
| Conversation | New group | "You created Friday Night." Voice call, Start game, Invite |
| Conversation | Offline | "Offline. Messages will send when you're back." Queued messages show a clock |
| Conversation | Removed while open | "You're no longer in this group." Back to chats |
| Search | Nothing found | "No messages match 'pizza'." |
| Upload | Too large or wrong type | Said before uploading: "Images up to 10 MB" |
| Call | Connecting | Tiles with avatars, "Connecting..." and Cancel |
| Call | Microphone blocked | You join as a listener: "Your microphone is blocked. How to allow it" (exists today) |
| Call | Your connection drops | "Reconnecting..." over the call. Retries for about 30 s, then a Rejoin button |
| Call | Someone else drops | Their tile dims: "Reconnecting". Removed after 60 s |
| Call | Call full | "This call is full (16)." |
| Call | Ended before you joined | "This call has ended." Call back |
| Call | Calls unavailable | Call buttons hidden. Chat and games still work |
| Proposal | Not enough players | "Draw & Guess needs 3 players. Invite 1 more." Invite friends |
| Proposal | Someone unavailable at start | "Cat is in another game. Pick someone else or wait." |
| Proposal | Expired | The card turns grey: "No game this time." Suggest again |
| Game | Player's connection drops | Player: "Reconnecting... your turn timer is still running." Others: Offline badge. **Their call tile is separate and may still be connected** |
| Game | Player opened another page | Others see "Away". The player's call panel shows "Return to game" |
| Game | Spectator's connection drops | Reconnects and catches up on its own; players aren't told |
| Game | Spectator places full | "20 people are already watching." |

## 16. Phone and desktop

| | Phone (< 768 px) | Tablet (768–1023 px) | Desktop (≥ 1024 px) |
|---|---|---|---|
| Chats | One screen at a time | List and conversation | List, conversation and About |
| Call | Full screen, 2 tiles per row | Full screen, 3 per row | Tiles with a side panel |
| Call while playing | 44 px strip and a Call tab | Floating panel | Floating panel |
| Start a game, invite | Bottom sheet | Dialog | Dialog |
| Proposal card | Bottom sheet over the call, inline in chat | Card in the call | Card in the call bar |
| Result | Full-width sheet | Overlay | Overlay on the board |

- Section 5.5 applies to every new screen: contrast, 44 px targets, keyboard use and reduced motion.
- **New for social screens:** new messages and proposals are announced politely to screen readers; an incoming call is announced at once and takes focus; Escape shrinks a call but never leaves it.

## 17. Reusable components

| Component | Used in | Based on |
|---|---|---|
| `ConversationList`, `ConversationRow` | Chats | New |
| `MessageList`, `MessageBubble`, `MessageComposer` | Conversations, the call's Chat tab, the in-game chat | New; replaces `ChatPanel` outside room lobbies |
| `CallCard`, `ProposalCard`, `ResultCard` | Chat, call, result screen | New, one design with three sizes |
| `LiveBar` | Group header, Play page, floating panel | New |
| `CallStage`, `CallControls`, `ParticipantTile` | Full call | Existing `VideoTile`, `call-icons` |
| `CallPanel` (floating) | Everywhere else | Existing; gains the game status line |
| `CallStrip` | Phone, during a game | New |
| `IncomingCallDialog` | App-wide | New |
| `PeoplePicker` | New group, new call, invite, choose players | Existing `FriendSearch` and friends store |
| `GamePicker`, `PlayerSlots` | Start game | Existing catalog and `ConfigFields` |
| `PostGameOverlay` | Every game | Existing `ResultBanner`, `PlayerRecord`; replaces `RematchControl` for proposal games |
| `SpectatorBar` | `GameShell` | New |
| `PresenceDot` | Everywhere | Existing `Avatar`; adds in call and away |

## 18. Frontend architecture

```
apps/web/src/core/
  conversations/   list, thread, composer, group management; store + outbox
  calls/           existing; keyed by callId instead of roomId; adds call page, invitations, waiting
  proposals/       game picker, player slots, proposal card, store
  game-sessions/   existing; adds spectator role, SpectatorBar, PostGameOverlay
  activity/        LiveBar and "what is happening here", read-only, combines the others
```

- **One store per lifecycle.** `activity` reads from them and owns nothing. No component writes to two stores to keep them in step; the server's events do that.
- **`CallDock` stays mounted in the app layout,** outside the routes. Moving between chat, call and game never reconnects the call.
- **Game modules change little.** They still never import `core`. `GameSessionViewProps` gains `viewerRole: 'player' | 'spectator'` and a `postGame` slot. With `private` state empty, views show the board without controls. Each view must be checked for this: Bingo expects its own board, and Chess chooses a side from yours.
- **Going to a game:** only accepted players and people who chose Watch are moved. Today `session:started` moves everyone who receives it, which stays correct because it is sent only to players; spectators get their own signal.
- **Sending messages:** shown at once with a client id, then confirmed. A retry with the same id can't send twice.
- **Loading:** Chats and the call page are separate bundles. LiveKit is still loaded only when joining a call.

## 19. Backend design

### 19.1 Modules and direction of dependency

```mermaid
flowchart LR
  proposals --> calls
  proposals --> conversations
  proposals --> rooms
  rooms --> sessions[game-sessions]
  spectators --> sessions
  spectators -. access check .-> proposals
  calls --> conversations
  activity -. reads .-> calls
  activity -. reads .-> proposals
  activity -. reads .-> sessions
```

- `calls` never imports games, proposals or sessions. `game-sessions` never imports calls or conversations. An architecture test enforces both, like the existing game boundaries.
- The spectator check goes through a small access function that `proposals` registers at startup, so `game-sessions` doesn't import it.
- Anything flowing the other way uses the existing `platformEvents` bus.

### 19.2 Entities

| Entity | Main fields |
|---|---|
| `Conversation` | kind `DIRECT`/`GROUP`, `directKey` (unique pair), name, avatar, description, `invitePolicy`, `lastSeq`, `deletedAt` |
| `ConversationMember` | role `OWNER`/`ADMIN`/`MEMBER`, status `INVITED`/`ACTIVE`/`LEFT`/`REMOVED`, `visibleFromSeq`, `lastDeliveredSeq`, `lastReadSeq`, notifications `ALL`/`MENTIONS`/`NONE` |
| `Message` | `seq` (unique per conversation), kind `TEXT`/`MEDIA`/`SYSTEM`/`CALL`/`PROPOSAL`, body (up to 2,000 characters), `replyToId`, `clientId` (unique per author), `refId`, edited and deleted times |
| `MessageReaction` | message, user, emoji (unique together) |
| `Attachment` | uploader, storage key, type, size, dimensions, status `PENDING`/`READY`/`REJECTED` |
| `CallSession` | `conversationId?`, `roomId?`, `hostId`, `invitePolicy`, `locked`, `spectatorsMuted`, start and end times, end reason |
| `CallParticipant` | first joined, last left, status `JOINED`/`LEFT`/`REMOVED` |
| `CallInvitation` | inviter, invitee, status, `ringUntil` |
| `GameProposal` | `callId?`, `conversationId?`, `gameId`, config, `proposerId`, status, `expiresAt`, `sessionId?` |
| `GameProposalResponse` | user, answer `INVITED`/`PLAYING`/`WAITING`/`WATCHING`/`DECLINED`, `answeredAt` (orders slots) |
| `SessionSpectator` | session, user, joined, left |
| `UserBlock`, `Report` | who, whom; what, why, status |

**Database rules that prevent races:**
- One live `CallSession` per conversation, and one open `GameProposal` per call and per conversation (partial unique indexes).
- Answers lock the proposal row, so two people can't take the last slot. Rooms already do this for seats.
- Read state is one number per member, not one row per message.

**How a proposal becomes a game:**
- Accepted players go into a private `GameRoom` with the new origin `PROPOSAL`, and `gameSessionService.start(roomId, null)` starts it. Results, history, stats, timers and reconnects work unchanged.
- Play again with the same players reuses that room, so `matchNumber` still rotates who starts and swaps chess colours. A different line-up gets a new room.
- The room closes when it is replaced, or 10 minutes after its last game.

**Existing room calls:** a call opened from a room lobby becomes a `CallSession` with a `roomId`.
- Leaving a custom room no longer ends your call.
- In a quick match with strangers, leaving the match still leaves its call.
- Being kicked from a room still removes you from the call that started there.

### 19.3 Events

| Area | Client → server | Server → client |
|---|---|---|
| Conversations | `conversation:subscribe`, `message:send`, `message:read`, `conversation:typing` | `conversation:updated`, `message:new`, `message:updated`, `conversation:receipt`, `conversation:typing` |
| Calls | `call:join`, `call:leave` | `call:state`, `call:invited`, `call:invitation:updated`, `call:host:changed`, `call:ended` |
| Proposals | – (HTTP) | `proposal:opened`, `proposal:updated`, `proposal:closed` |
| Sessions | `session:subscribe` (now also spectators) | existing events, plus `session:spectators`, `session:watch:started` |

Creating, inviting, answering and managing use HTTP, like rooms today. Messages, typing and presence use the socket.

**New channels:** `conversation:<id>`, `call:<id>`, and `session:<id>:spectators`, which receives public state only.

### 19.4 Flow: two games in one call

```mermaid
sequenceDiagram
  actor Ana
  actor Dev
  participant P as proposals
  participant S as game-sessions
  participant C as calls
  Note over C: Call live with Ana, Ben, Cat, Dev, Eli
  Ana->>P: propose Ludo to Ben and Cat
  P-->>Dev: proposal opened, Play or Watch
  Dev->>P: Watch
  P->>P: Ben and Cat accept
  P->>S: create room with 3 players and start
  S-->>Ana: session started
  S-->>Dev: watch started
  S->>S: game finishes, results saved
  S-->>P: session ended (event bus)
  S-->>Ana: result
  Note over C: The call received no message at all
  Dev->>P: propose Chess to Ben
  P->>P: Ben accepts
  P->>S: create room with 2 players and start
  S-->>Dev: session started
```

### 19.5 Running it in production

- **Call presence:** the socket announcement stays, for speed. Every 30 s, and at startup, the server compares each live call with LiveKit's participant list and corrects any difference. A restart therefore no longer loses track of calls.
- **Single API instance:** still required. New timers (ringing, grace, proposal expiry) are stored as times in the database and picked up again after a restart, as game deadlines are.
- **LiveKit usage** grows, because calls now outlast games and one person can wait alone. Check the plan's participant-minute allowance before phase S1 ships.
- **Deploy order:** the web app deploys automatically and the API doesn't, so each phase ships the API first. The old `/api/calls/rooms/:roomId/token` route stays for one release.

## 20. Security and authorization

**The server checks every action.** Hidden buttons are never the protection.

| Action | Allowed when |
|---|---|
| Read or send in a conversation | Active member; reading starts at `visibleFromSeq` |
| Get a call token | Active member of the call's group, holder of a valid invitation, or member of the call's room; not removed; call not full or locked |
| Invite to a call | In the call now, the policy allows it, and the invitee is your friend (or in the same group) |
| Remove, lock, mute spectators, end the call | Call host |
| Propose a game | In the call, or an active group member |
| Answer a proposal | You were invited, or you belong to its call or group |
| Make a game move | Active `GamePlayer` in that session (exists) |
| Watch | You belong to the proposal's call or group, or were invited to it. Never open to everyone |

- **Spectators can't act or peek.** They have no `GamePlayer` row, so the runtime refuses their moves. They get `getPublicState` only, never private state. A test per game checks that neither the state nor any event sent to spectators reveals Bingo boards or the drawing word.
- **The drawing word in chat.** Room chat is already off in Draw & Guess. During that game its **active players** also can't post in the linked group; spectators and other members can, because they don't know the word. Voice and private messages can't be policed: the drawer sees "Don't say the word!".
- **Removed from a call means out.** Today a removed person could reconnect with a token that is still valid (up to 10 minutes). Tokens drop to 2 minutes, and the LiveKit check removes anyone who shouldn't be there.
- **Muted spectators** are muted through LiveKit permissions, not only in the interface.
- **Blocking:** no messages, calls, invitations or proposals in either direction. In shared groups, the blocked person's messages are hidden behind "Blocked". If a blocked person is in a call, you are warned before joining.
- **Friends of friends:** any participant can invite, so you may meet strangers in a call. The join screen lists who is in it first.
- **Limits:** messages 5 per second; invitations 20 per minute; new groups 10 per hour; uploads 30 per hour; all per user, on top of today's limits.
- **Files:**
  - Images up to 10 MB (JPEG, PNG, WebP, GIF) and PDF or text up to 20 MB. No video at first.
  - Uploads use short-lived signed links. The server checks the real file type and re-encodes images, which removes location data.
  - Files are served from a separate domain through expiring links, for members only.
- **Messages are shown as plain text** with safe links, never as HTML. No link previews at first, because fetching them would expose the server to abuse.
- **Privacy:** calls are never recorded. Call history keeps who, when and how long. Chat is protected in transit but **not end-to-end encrypted**, and the interface won't claim it is. Read receipts and online status can be turned off.

## 21. Acceptance scenarios

| | Scenario | What happens | Group | Call | Game |
|---|---|---|---|---|---|
| **A** | Seven friends, group, call, Draw & Guess | Ana creates the group (12.3), taps Video call, six join. Start game → Draw & Guess, seven of ten slots, all accept, it starts. The result shows over the live call | Active | Live throughout | Runs, finishes |
| **B** | Three play Ludo, two watch | Ana picks Ben and Cat. Dev and Eli choose Watch. Moves from Dev or Eli are refused by the server. All five keep talking | – | Live, 5 | 3 players, 2 spectators |
| **C** | New friend joins an active call | Ben opens Invite and rings Gus. Gus joins the call as neither player nor spectator, and sees the LIVE card with Watch | Gus isn't added | 5 → 6 people | Unaffected |
| **D** | Game ends, then Chess | On the result screen Dev picks Chess and Ben. Ben accepts, the others watch or stay in the call | – | Same call ID throughout | Session 1 finished, session 2 starts |
| **E** | Nobody wants another game | Everyone taps Continue hanging out, or 60 s pass. The proposal expires and the result becomes a chip | – | Live | Finished, room closes later |
| **F** | One person remains | Four leave. The last sees "Waiting for friends to join" and can invite. No time limit | – | Waiting, not ended | – |
| **G** | Game invitation from a group | Ana sends Bingo to the group. Three tap Play, one taps Watch, three ignore it. Only Ana and those four are moved | Active, card in chat | None needed | 4 players with Ana, 1 spectator |
| **H** | Player drops from the game, stays in the call | Cat's game connection fails. The game shows Offline and Cat's timer runs. Cat's call tile stays connected, since it is a separate connection. "Return to game" brings Cat back | – | Cat connected | Cat offline, then back |
| **I** | Player leaves the call, game continues | Ben picks "Leave the call only". Ben's tile goes; Ben's seat and turns stay | – | Live for the others | Unaffected |

Each scenario becomes an automated browser test and must pass before its phase is done.

## 22. Roadmap for Part 2

Calls and games come first: after S3, the core idea (call, play, play again, keep talking) works end to end, before any chat is built.

| Phase | Scope | Size | Needs | Proves |
|---|---|---|---|---|
| **S1: Independent calls** (built) | `CallSession`, participants, invitations, waiting screen, host handover, call page, blocking, moving room calls over, LiveKit checks | L | – | C, F |
| **S2: Spectators** | `SessionSpectator`, spectator channel, `viewerRole` in all five games, secrecy tests, "away" status | M | – | Part of B |
| **S3: Proposals and result screen** | Proposals, start from a call, player slots, `PostGameOverlay`, repeat games | L | S1, S2 | B, D, E, H, I |
| **S4: Conversations** | Chats tab, direct and group text chat, roles, read state, typing, replies, reactions, notifications, reporting | L | S1 (blocking) | – |
| **S5: Group hub** | Calls and games from a group, invite cards, live bar, "Make this a group" | M | S3, S4 | A, G |
| **S6: Media and search** | Photos, files, group photos, message search | M | S4, storage account | – |
| **S7: Reach and polish** | Notifications and ringing when PlayBits is closed, joining Draw & Guess midway, 16-person and 50-member load tests | M | S5 | – |

- Each phase is its own branch and PR, and ships only with the full test suite passing.
- **Until S7, calls ring only while PlayBits is open in a browser tab.** On iPhones, closed-app notifications also need the site added to the Home Screen.
- **Effect on Part 1:** S2 replaces the spectator work in phase 5. Ratings and the rest of phases 5 and 6 come after S5.

**Main risks:**

| Risk | Answer |
|---|---|
| Moving live calls from rooms to call sessions breaks today's calls | S1 changes no game code; the existing call tests must pass before and after |
| A spectator sees something secret | One secrecy test per game, before spectating is turned on for it |
| Phone browsers pause calls in the background | Test on real Android and iPhone devices in S1; the call rejoins on return |
| Chat grows into a project of its own | S4 is text only; media, search and closed-app notifications come later |

## 23. Decisions to approve

| # | Question | Recommendation |
|---|---|---|
| 1 | Build order | Calls and games first (S1–S3), then chat (S4–S6) |
| 2 | Joining a game midway | Only Draw & Guess. In the others, "Play next game" |
| 3 | Who can invite to a call | Everyone in it. The host can restrict it |
| 4 | Guests in a group call | They get the call but not the group's chat |
| 5 | Group chat during Draw & Guess | Off for active players, on for everyone else |
| 6 | Old messages for new group members | Hidden; they see messages from when they joined |
| 7 | Media storage (S6 only) | Cloudflare R2. Needs an account you create |
