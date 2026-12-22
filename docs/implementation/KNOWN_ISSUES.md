# Known issues and limits

- **Single API instance.** Presence, the matchmaking queue, the per-session
  mutex and deadline timers are in memory. Correctness under two instances is
  still protected by DB row locks and versions, but presence/matchmaking would
  split and timers would fire twice (the second is ignored as stale). Move them
  to Redis before scaling out. The Socket.IO Redis adapter is already supported
  (`REDIS_URL`).
- **Timers after a crash** are re-armed on boot (`resumeActiveSessions`); an
  overdue deadline fires immediately, so a long outage ends turns at once.
- **Prisma back-relations.** Prisma requires the opposite side of a relation, so
  `GameSession`/`GamePlayer` in `platform.prisma` list Bingo relation fields.
  This is the only Bingo mention in platform code (schema only; the architecture
  test scans TypeScript). Each new game adds its own back-relation lines.
- **Client clock skew.** Countdown timers use the server's absolute deadline and
  the browser clock; a skewed clock shows a slightly wrong countdown (the server
  is authoritative).
- **Spectators** are not supported (`supportedFeatures.spectators = false`);
  `/play/:id` for a non-participant returns `NOT_A_PARTICIPANT`.
- **No ESLint/Prettier config** yet; type checking and the architecture tests
  are the enforced gates.
- **Root `pnpm` scripts** call `pnpm`; without a global pnpm (or `corepack
  enable`), use `scripts/*.ps1`, which call `corepack pnpm@9.15.9` directly.
- **`db:reset`** runs `prisma migrate reset --force`. Prisma blocks it when run
  by an AI agent without explicit user consent; run `scripts/reset-database.ps1`
  yourself.
- **Notifications** are kept forever (no retention job yet); invitations expire
  after 15 minutes via a sweep job.
- **Calls assume one API instance:** their state is in PostgreSQL, but which
  sockets have announced themselves, and the wake-up timers, are in memory.
- **A caller who hangs up before 45 s** stops the ringing without leaving a
  missed-call notification.
- **Incoming calls need an open tab:** there are no push notifications yet, and
  browsers play the ring sound only after the page has been used once.
- **Calls are not tested on real Android and iPhone devices** in the background;
  only phone-sized headless Chrome was used.
- **Calls on phones over the LAN** need HTTPS (browsers block camera and microphone
  on plain-HTTP non-localhost origins) and a reachable `LIVEKIT_NODE_IP`. The dev
  LiveKit server uses the public dev key pair; never expose it to the internet.
- **Audio output selection** appears only where the browser supports
  `AudioContext.setSinkId` (Chromium); Safari and Firefox play through the system default.
- **Screen sharing** is offered only where `getDisplayMedia` exists, so it is hidden
  on most phones.
- **One flaky observation:** in one of about ten full browser runs, one of five
  headless players timed out joining the call (20 s); it did not happen again in
  later runs. The cause was not found (likely local CPU load from five Chrome
  instances with fake media).

- **Draw & Guess canvas buffer is in memory, on one API instance.** A late joiner
  gets the current drawing from that buffer (`session:relay:sync`); with several
  API instances it would need Redis. Saved drawings (in the database) are not affected.
- **A Draw & Guess drawer who reloads mid-stroke** loses only the unsent part of
  that stroke (at most 50 ms of drawing); the rest of the drawing is restored.
