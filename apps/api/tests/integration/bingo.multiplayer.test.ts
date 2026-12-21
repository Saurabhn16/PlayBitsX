import type {
  ProfileDto,
  RematchResultDto,
  SessionDto,
  SessionEndedPayload,
  SessionPlayerConnectionPayload,
  SessionStartedPayload,
} from '@bitlobby/contracts';
import type {
  BingoGameResultEvent,
  BingoLineCompletedEvent,
  BingoNumberCalledEvent,
  BingoStateSync,
} from '@bitlobby/contracts/games/bingo';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RunningServer } from '../../src/server';
import {
  closeAll,
  connectSocket,
  createPlayer,
  emitAck,
  emitOk,
  EventRecorder,
  prisma,
  requestId,
  resetDatabase,
  setupRoom,
  startTestServer,
  type TestPlayer,
} from './support/harness';

let server: RunningServer;
let players: TestPlayer[] = [];

beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server.close();
  await prisma.$disconnect();
});
beforeEach(resetDatabase);
afterEach(() => closeAll(players));

interface Tracked {
  player: TestPlayer;
  state: EventRecorder<BingoStateSync>;
  called: EventRecorder<BingoNumberCalledEvent>;
  lines: EventRecorder<BingoLineCompletedEvent>;
  result: EventRecorder<BingoGameResultEvent>;
  ended: EventRecorder<SessionEndedPayload>;
  started: EventRecorder<SessionStartedPayload>;
}

function track(player: TestPlayer): Tracked {
  return {
    player,
    state: new EventRecorder(player.socket, 'bingo:game:state'),
    called: new EventRecorder(player.socket, 'bingo:number:called'),
    lines: new EventRecorder(player.socket, 'bingo:line:completed'),
    result: new EventRecorder(player.socket, 'bingo:game:result'),
    ended: new EventRecorder(player.socket, 'session:ended'),
    started: new EventRecorder(player.socket, 'session:started'),
  };
}

async function startSession(count: number) {
  players = await Promise.all(Array.from({ length: count }, () => createPlayer(server)));
  const tracked = players.map(track);
  const room = await setupRoom(players);
  const start = await players[0]!.api.post<{ sessionId: string }>(`/api/rooms/${room.id}/start`);
  expect(start.status).toBe(201);
  const { sessionId } = start.body;
  for (const t of tracked) {
    expect((await t.started.next()).sessionId).toBe(sessionId);
    await emitOk(t.player.socket, 'session:subscribe', { sessionId });
    await t.state.next((s) => s.sessionId === sessionId);
  }
  return { room, sessionId, tracked };
}

/** The player whose turn it is calls the lowest uncalled number until the game ends. */
async function playToCompletion(sessionId: string, tracked: Tracked[]) {
  const host = tracked[0]!;
  let calls = 0;
  for (;;) {
    const latest = host.state.last()!;
    if (latest.public.phase === 'FINISHED') return calls;
    const current = tracked.find((t) => t.player.id === latest.public.currentPlayerId)!;
    const called = new Set(latest.public.calls.map((c) => c.number));
    const number = [...Array(25).keys()].map((i) => i + 1).find((n) => !called.has(n))!;
    const ack = await emitAck(current.player.socket, 'bingo:number:call', {
      sessionId,
      requestId: requestId(),
      expectedVersion: latest.version,
      payload: { number },
    });
    expect(ack).toMatchObject({ ok: true, data: { version: latest.version + 1, duplicate: false } });
    await host.state.next((s) => s.version === latest.version + 1);
    calls++;
    expect(calls).toBeLessThanOrEqual(25);
  }
}

describe.each([2, 5])('Bingo with %i players', (count) => {
  it('plays a complete game end-to-end and records results', async () => {
    const { room, sessionId, tracked } = await startSession(count);
    const [host, guest] = tracked as [Tracked, Tracked];

    // Setup phase: secret boards, shuffling, host-only start.
    const initial = guest.state.last()!;
    expect(initial.public.phase).toBe('SETUP');
    expect(initial.public.players).toHaveLength(count);
    expect(initial.private?.board).toHaveLength(25);
    expect(initial.public.revealedBoards).toBeNull();

    await emitOk(guest.player.socket, 'bingo:board:shuffle', { sessionId, requestId: requestId(), payload: {} });
    const shuffled = await guest.state.next((s) => s.version === initial.version + 1);
    expect(shuffled.private!.board).not.toEqual(initial.private!.board);
    expect(shuffled.private!.shufflesRemaining).toBe(initial.private!.shufflesRemaining - 1);

    const notHost = await emitAck(guest.player.socket, 'bingo:game:start', { sessionId, requestId: requestId() });
    expect(notHost).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });

    await emitOk(host.player.socket, 'bingo:game:start', { sessionId, requestId: requestId() });
    const playing = await host.state.next((s) => s.public.phase === 'PLAYING');
    expect(playing.public.currentPlayerId).toBe(host.player.id);

    const outOfTurn = await emitAck(guest.player.socket, 'bingo:number:call', {
      sessionId,
      requestId: requestId(),
      payload: { number: 1 },
    });
    expect(outOfTurn).toMatchObject({ ok: false, error: { code: 'NOT_YOUR_TURN' } });

    const calls = await playToCompletion(sessionId, tracked);

    // Every player saw every call, the result and the platform session end.
    for (const t of tracked) {
      const result = await t.result.next();
      expect(result.data.winnerIds.length).toBeGreaterThan(0);
      await t.ended.next((e) => e.sessionId === sessionId);
      await t.called.next((c) => c.data.call.sequence === calls);
      expect(t.called.received).toHaveLength(calls);
    }
    expect(host.lines.received.length).toBeGreaterThan(0);

    const final = host.state.last()!;
    expect(final.public.phase).toBe('FINISHED');
    expect(final.public.finishReason).toBe('LINES_COMPLETED');
    expect(Object.keys(final.public.revealedBoards!)).toHaveLength(count);
    const winners = final.public.winnerIds;

    // Platform records: results, history, stats, session + room state.
    const session = await prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId } });
    expect(session).toMatchObject({ status: 'COMPLETED', gameId: 'bingo' });
    expect(await prisma.gameResult.count({ where: { sessionId } })).toBe(count);
    const history = await prisma.gameHistory.findUniqueOrThrow({ where: { sessionId } });
    expect(history.winnerIds.sort()).toEqual([...winners].sort());
    expect(await prisma.playerGameStats.count({ where: { gameId: 'bingo' } })).toBe(count);
    expect((await prisma.gameRoom.findUniqueOrThrow({ where: { id: room.id } })).status).toBe('LOBBY');

    // Bingo-owned records.
    expect(await prisma.calledNumber.count({ where: { sessionId } })).toBe(calls);
    expect(await prisma.boardCell.count({ where: { board: { sessionId }, markedAt: { not: null } } })).toBe(calls * count);
    const progress = await prisma.bingoLineProgress.findMany({ where: { board: { sessionId } }, include: { board: true } });
    for (const p of progress) {
      expect(p.completedLines).toBe(final.public.players.find((x) => x.id === p.board.userId)!.completedLines);
      if (winners.includes(p.board.userId)) expect(p.reachedTargetAt).not.toBeNull();
    }

    // Platform read APIs.
    const leaderboard = await host.player.api.get('/api/leaderboards/bingo');
    expect(leaderboard.body.entries.filter((e: { wins: number }) => e.wins === 1)).toHaveLength(winners.length);
    const historyList = await guest.player.api.get('/api/history');
    expect(historyList.body[0]).toMatchObject({ sessionId, gameId: 'bingo', playerCount: count });
    const detail = await guest.player.api.get(`/api/history/${sessionId}`);
    expect(detail.body.standings).toHaveLength(count);
    expect((detail.body.summary.calledNumbers as number[]).length).toBe(calls);
    const notifications = await guest.player.api.get('/api/notifications');
    expect(notifications.body.items.some((n: { type: string }) => n.type === 'GAME_RESULT')).toBe(true);

    // Actions after the end are rejected; the room can host a rematch.
    const late = await emitAck(host.player.socket, 'bingo:number:call', { sessionId, requestId: requestId(), payload: { number: 1 } });
    expect(late).toMatchObject({ ok: false, error: { code: 'SESSION_NOT_ACTIVE' } });
    for (const t of tracked.slice(1)) await t.player.api.post(`/api/rooms/${room.id}/ready`, { ready: true });
    const rematch = await host.player.api.post(`/api/rooms/${room.id}/start`);
    expect(rematch.status).toBe(201);
    expect(rematch.body.sessionId).not.toBe(sessionId);
  });
});

describe('Bingo rooms and player management', () => {
  it('enforces room capacity, readiness, host-only start and minimum players', async () => {
    players = await Promise.all(Array.from({ length: 6 }, () => createPlayer(server)));
    const [host, second, ...rest] = players as [TestPlayer, TestPlayer, ...TestPlayer[]];
    const room = (await host.api.post('/api/rooms', { gameId: 'bingo', maxPlayers: 5 })).body;

    expect((await host.api.post(`/api/rooms/${room.id}/start`)).body.error.code).toBe('NOT_ENOUGH_PLAYERS');
    await second.api.post('/api/rooms/join', { code: room.code });
    expect((await host.api.post(`/api/rooms/${room.id}/start`)).body.error.code).toBe('PLAYERS_NOT_READY');
    await second.api.post(`/api/rooms/${room.id}/ready`, { ready: true });
    expect((await second.api.post(`/api/rooms/${room.id}/start`)).body.error.code).toBe('NOT_ROOM_HOST');

    for (const p of rest.slice(0, 3)) expect((await p.api.post('/api/rooms/join', { code: room.code })).status).toBe(200);
    const full = await rest[3]!.api.post('/api/rooms/join', { code: room.code });
    expect(full.body.error.code).toBe('ROOM_FULL');

    expect((await host.api.post('/api/rooms', { gameId: 'bingo', maxPlayers: 6 })).status).toBe(400);
    expect((await host.api.post('/api/rooms', { gameId: 'checkers' })).body.error.code).toBe('UNKNOWN_GAME');
    expect((await host.api.post('/api/rooms', { gameId: 'bingo', config: { winningLines: 99 } })).status).toBe(400);
  });

  it('forfeits players who leave mid-game and ends with the last player standing', async () => {
    const { room, sessionId, tracked } = await startSession(3);
    const [a, b, c] = tracked as [Tracked, Tracked, Tracked];
    const leftEvents = new EventRecorder(c.player.socket, 'session:player:left');
    await emitOk(a.player.socket, 'bingo:game:start', { sessionId, requestId: requestId() });
    await c.state.next((s) => s.public.phase === 'PLAYING');

    // The host leaves on their own turn: turn and host pass on.
    expect((await a.player.api.post(`/api/rooms/${room.id}/leave`)).status).toBe(204);
    await leftEvents.next((e) => e.userId === a.player.id);
    const afterLeave = await c.state.next((s) => s.public.players.some((p) => p.status === 'FORFEITED'));
    expect(afterLeave.public.currentPlayerId).toBe(b.player.id);
    expect(afterLeave.public.hostId).toBe(b.player.id);
    expect((await prisma.gameRoom.findUniqueOrThrow({ where: { id: room.id } })).hostId).toBe(b.player.id);

    // Forfeit via the session endpoint (stays in the room).
    expect((await b.player.api.post(`/api/sessions/${sessionId}/leave`)).status).toBe(204);
    const result = await c.result.next();
    expect(result.data).toMatchObject({ winnerIds: [c.player.id], reason: 'LAST_PLAYER_STANDING' });
    const outcomes = await prisma.gameResult.findMany({ where: { sessionId } });
    expect(outcomes.find((r) => r.userId === c.player.id)?.outcome).toBe('WIN');
    expect(outcomes.filter((r) => r.outcome === 'FORFEIT')).toHaveLength(2);
  });

  it('lets a disconnected player resubscribe and recover the same board', async () => {
    const { sessionId, tracked } = await startSession(2);
    const guest = tracked[1]!;
    const before = guest.state.last()!;
    guest.player.socket.disconnect();

    const { connectSocket } = await import('./support/harness');
    const socket = await connectSocket(server.url, guest.player.auth.accessToken);
    players.push({ ...guest.player, socket });
    const sync = new EventRecorder<BingoStateSync>(socket, 'bingo:game:state');
    await emitOk(socket, 'session:subscribe', { sessionId });
    const recovered = await sync.next();
    expect(recovered.private!.board).toEqual(before.private!.board);
    expect(recovered.version).toBe(before.version);

    const active = await guest.player.api.get('/api/sessions/active');
    expect(active.body).toMatchObject({ id: sessionId, gameId: 'bingo' });
    const outsider = await createPlayer(server);
    players.push(outsider);
    expect(await emitAck(outsider.socket, 'session:subscribe', { sessionId })).toMatchObject({
      ok: false,
      error: { code: 'NOT_A_PARTICIPANT' },
    });
  });
});

describe('rematch', () => {
  /** Starts a session for `count` players and plays it to the end. */
  async function finishedGame(count: number) {
    const game = await startSession(count);
    await emitOk(game.tracked[0]!.player.socket, 'bingo:game:start', { sessionId: game.sessionId, requestId: requestId() });
    await game.tracked[0]!.state.next((s) => s.public.phase === 'PLAYING');
    await playToCompletion(game.sessionId, game.tracked);
    for (const t of game.tracked) await t.ended.next((e) => e.sessionId === game.sessionId);
    return game;
  }
  const vote = (t: Tracked, roomId: string) => t.player.api.post<RematchResultDto>(`/api/rooms/${roomId}/rematch`);

  it('starts the next game with the same players once every member votes', async () => {
    const { room, sessionId, tracked } = await finishedGame(2);
    const [a, b] = tracked as [Tracked, Tracked];

    const outsider = await createPlayer(server);
    players.push(outsider);
    expect((await outsider.api.post(`/api/rooms/${room.id}/rematch`)).status).toBe(403);

    const first = await vote(b, room.id);
    expect(first.status).toBe(200);
    if (first.body.status !== 'waiting') throw new Error(`expected waiting, got ${JSON.stringify(first.body)}`);
    const readiness = Object.fromEntries(first.body.room.members.map((m) => [m.user.id, m.isReady]));
    expect(readiness).toEqual({ [a.player.id]: false, [b.player.id]: true });
    expect(first.body.room.status).toBe('LOBBY');

    const second = await vote(a, room.id);
    if (second.body.status !== 'started') throw new Error(`expected started, got ${JSON.stringify(second.body)}`);
    const next = second.body.sessionId;
    expect(next).not.toBe(sessionId);
    for (const t of tracked) expect((await t.started.next((e) => e.sessionId === next)).roomId).toBe(room.id);
    const session = await prisma.gameSession.findUniqueOrThrow({ where: { id: next }, include: { players: true } });
    expect(session.players.map((p) => p.userId).sort()).toEqual([a.player.id, b.player.id].sort());
    expect(session.config).toMatchObject({ turnTimeLimitSeconds: 120, setupTimeLimitSeconds: 180 });

    // A late vote joins the rematch that is already running.
    expect((await vote(b, room.id)).body).toEqual({ status: 'started', sessionId: next });
  });

  it('starts exactly one session when the last votes arrive together', async () => {
    const { room, tracked } = await finishedGame(3);
    const [a, b, c] = tracked as [Tracked, Tracked, Tracked];
    expect((await vote(a, room.id)).body.status).toBe('waiting');

    // The room lock orders the two votes: the first may still see the other missing.
    const votes = (await Promise.all([vote(b, room.id), vote(c, room.id)])).map((v) => v.body);
    const started = votes.filter((v) => v.status === 'started');
    expect(started.length).toBeGreaterThanOrEqual(1);
    expect(new Set(started.map((v) => v.sessionId)).size).toBe(1);
    for (const t of tracked) await t.started.next((e) => e.sessionId === started[0]!.sessionId);
    expect(await prisma.gameSession.count({ where: { roomId: room.id } })).toBe(2);
    expect(await prisma.gameSession.count({ where: { roomId: room.id, status: 'ACTIVE' } })).toBe(1);
  });

  it('rotates the first caller and deals fresh boards in the rematch', async () => {
    const { room, sessionId, tracked } = await finishedGame(2);
    const [a, b] = tracked as [Tracked, Tracked];
    const oldBoard = a.state.last()!.private!.board;
    await vote(a, room.id);
    const started = (await vote(b, room.id)).body as { sessionId: string };
    for (const t of tracked) {
      await t.started.next((e) => e.sessionId === started.sessionId);
      await emitOk(t.player.socket, 'session:subscribe', { sessionId: started.sessionId });
    }
    const setup = await a.state.next((s) => s.sessionId === started.sessionId);
    expect(setup.private!.board).not.toEqual(oldBoard);
    await emitOk(a.player.socket, 'bingo:game:start', { sessionId: started.sessionId, requestId: requestId() });
    const playing = await a.state.next((s) => s.sessionId === started.sessionId && s.public.phase === 'PLAYING');
    // Match 1 began with the host's seat; the rematch begins with the next seat.
    expect(playing.public.currentPlayerId).toBe(b.player.id);
    expect(sessionId).not.toBe(started.sessionId);
  });

  it('sends everyone back to the lobby when a member declines', async () => {
    const { room, tracked } = await finishedGame(2);
    const [a, b] = tracked as [Tracked, Tracked];
    const declined = new EventRecorder(a.player.socket, 'room:rematch:declined');
    expect((await vote(a, room.id)).body.status).toBe('waiting');
    const res = await b.player.api.post<{ members: { isReady: boolean }[] }>(`/api/rooms/${room.id}/rematch/decline`);
    expect(res.status).toBe(200);
    expect(res.body.members.every((m) => !m.isReady)).toBe(true);
    expect(await declined.next()).toEqual({ roomId: room.id, userId: b.player.id });
    // The next vote starts a fresh tally.
    expect((await vote(b, room.id)).body.status).toBe('waiting');
  });

  it('waits while a member has not voted, and a cancelled vote counts as not voted', async () => {
    const { room, tracked } = await finishedGame(2);
    const [a, b] = tracked as [Tracked, Tracked];
    expect((await vote(a, room.id)).body.status).toBe('waiting');
    expect((await a.player.api.post(`/api/rooms/${room.id}/ready`, { ready: false })).status).toBe(200);
    expect((await vote(b, room.id)).body.status).toBe('waiting');
    expect(await prisma.gameSession.count({ where: { roomId: room.id } })).toBe(1);
  });
});

describe('live connection status and player stats', () => {
  it('tells the other players when someone disconnects and comes back', async () => {
    const { sessionId, tracked } = await startSession(2);
    const [a, b] = tracked as [Tracked, Tracked];
    const connection = new EventRecorder<SessionPlayerConnectionPayload>(a.player.socket, 'session:player:connection');
    const connectedOf = async () =>
      Object.fromEntries((await a.player.api.get<SessionDto>(`/api/sessions/${sessionId}`)).body.players.map((p) => [p.user.id, p.connected]));
    expect(await connectedOf()).toEqual({ [a.player.id]: true, [b.player.id]: true });

    b.player.socket.disconnect();
    expect(await connection.next((e) => !e.connected)).toEqual({ sessionId, userId: b.player.id, connected: false });
    expect((await connectedOf())[b.player.id]).toBe(false);

    const back = await connectSocket(server.url, b.player.auth.accessToken);
    b.player.socket = back;
    expect(await connection.next((e) => e.connected)).toEqual({ sessionId, userId: b.player.id, connected: true });
    expect((await connectedOf())[b.player.id]).toBe(true);
  });

  it('records the best score, favourite opponent and head-to-head after a match', async () => {
    const { sessionId, tracked } = await startSession(2);
    const [a, b] = tracked as [Tracked, Tracked];
    await emitOk(a.player.socket, 'bingo:game:start', { sessionId, requestId: requestId() });
    await a.state.next((s) => s.public.phase === 'PLAYING');
    await playToCompletion(sessionId, tracked);
    await a.ended.next((e) => e.sessionId === sessionId);
    const results = await prisma.gameResult.findMany({ where: { sessionId } });
    const resultOf = (id: string) => results.find((r) => r.userId === id)!;

    const own = (await a.player.api.get<ProfileDto>(`/api/profiles/${a.player.username}`)).body;
    expect(own.stats[0]).toMatchObject({ gameId: 'bingo', gamesPlayed: 1, bestScore: resultOf(a.player.id).score });
    expect(own.favouriteOpponent).toMatchObject({ user: { id: b.player.id }, matches: 1 });
    expect(own.headToHead).toBeNull();

    const other = (await a.player.api.get<ProfileDto>(`/api/profiles/${b.player.username}`)).body;
    expect(other.favouriteOpponent).toBeNull();
    expect(other.headToHead).toEqual({
      matches: 1,
      viewerWins: resultOf(a.player.id).outcome === 'WIN' ? 1 : 0,
      theirWins: resultOf(b.player.id).outcome === 'WIN' ? 1 : 0,
    });
  });
});
