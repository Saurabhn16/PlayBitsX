# PlayBits — 5-game plan and UI/UX design

**Status:** agreed; Phase 0 and Connect Square live; Ludo, Chess and Draw & Guess built · **Date:** 2026-12-22 · **Scope:** game lineup, platform work, per-game rules and design, roadmap

| # | Game | Players | Game id | Status |
|---|---|---|---|---|
| 1 | Bingo | 2–5 | `bingo` | Live (scoreboard and stats in PR #4) |
| 2 | Ludo | 2–4 | `ludo` | Built (branch `feature/remaining-games`) |
| 3 | Connect Square (Dots and Boxes) | 2–4 | `squares` | Live (PR #6) |
| 4 | Draw & Guess | 3–10 | `draw` | Built (branch `feature/remaining-games`) |
| 5 | Chess | 2 | `chess` | Built (branch `feature/remaining-games`) |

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
