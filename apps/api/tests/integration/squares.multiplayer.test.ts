import type { HistoryDetailDto, RematchResultDto, SessionEndedPayload, SessionStartedPayload } from '@bitlobby/contracts';
import { lineCount, type SquaresLineDrawnEvent, type SquaresStateSync, type SquaresSummary } from '@bitlobby/contracts/games/squares';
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
  state: EventRecorder<SquaresStateSync>;
  drawn: EventRecorder<SquaresLineDrawnEvent>;
  ended: EventRecorder<SessionEndedPayload>;
  started: EventRecorder<SessionStartedPayload>;
}

const track = (player: TestPlayer): Tracked => ({
  player,
  state: new EventRecorder(player.socket, 'squares:game:state'),
  drawn: new EventRecorder(player.socket, 'squares:line:drawn'),
  ended: new EventRecorder(player.socket, 'session:ended'),
  started: new EventRecorder(player.socket, 'session:started'),
});

const GRID = 3;

async function subscribe(tracked: Tracked[], sessionId: string) {
  for (const t of tracked) {
    await emitOk(t.player.socket, 'session:subscribe', { sessionId });
    await t.state.next((s) => s.sessionId === sessionId);
  }
}

async function startSession(count: number) {
  players = await Promise.all(Array.from({ length: count }, () => createPlayer(server)));
  const tracked = players.map(track);
  const room = await setupRoom(players, { gridSize: GRID, turnTimeLimitSeconds: 120 }, count, 'squares');
  const start = await players[0]!.api.post<{ sessionId: string }>(`/api/rooms/${room.id}/start`);
  expect(start.status).toBe(201);
  const { sessionId } = start.body;
  for (const t of tracked) expect((await t.started.next()).sessionId).toBe(sessionId);
  await subscribe(tracked, sessionId);
  return { room, sessionId, tracked };
}

/** Whoever's turn it is draws the lowest open line, until the board is full. */
async function playToCompletion(sessionId: string, tracked: Tracked[]) {
  const watcher = tracked[0]!;
  let moves = 0;
  for (;;) {
    const latest = watcher.state.last()!;
    if (latest.public.phase === 'FINISHED') return moves;
    const current = tracked.find((t) => t.player.id === latest.public.currentPlayerId)!;
    const line = latest.public.lines.findIndex((owner) => owner === null);
    const ack = await emitAck(current.player.socket, 'squares:line:draw', {
      sessionId,
      requestId: requestId(),
      expectedVersion: latest.version,
      payload: { line },
    });
    expect(ack).toMatchObject({ ok: true, data: { version: latest.version + 1 } });
    await watcher.state.next((s) => s.version === latest.version + 1);
    expect(++moves).toBeLessThanOrEqual(lineCount(GRID));
  }
}

describe.each([2, 4])('Connect Square with %i players', (count) => {
  it('plays a full game through the server and records results, stats and history', async () => {
    const { sessionId, tracked } = await startSession(count);
    const [first, second] = tracked as [Tracked, Tracked];

    const initial = second.state.last()!;
    expect(initial.public).toMatchObject({ phase: 'PLAYING', gridSize: GRID, currentPlayerId: first.player.id, moveCount: 0 });
    expect(initial.public.lines).toHaveLength(lineCount(GRID));
    expect(initial.private).toEqual({ playerId: second.player.id, status: 'ACTIVE' });

    const outOfTurn = await emitAck(second.player.socket, 'squares:line:draw', { sessionId, requestId: requestId(), payload: { line: 0 } });
    expect(outOfTurn).toMatchObject({ ok: false, error: { code: 'NOT_YOUR_TURN' } });
    const offBoard = await emitAck(first.player.socket, 'squares:line:draw', { sessionId, requestId: requestId(), payload: { line: lineCount(GRID) } });
    expect(offBoard).toMatchObject({ ok: false, error: { code: 'INVALID_LINE' } });

    const moves = await playToCompletion(sessionId, tracked);
    expect(moves).toBe(lineCount(GRID));
    const ended = await first.ended.next((e) => e.sessionId === sessionId);
    expect(ended.sessionId).toBe(sessionId);
    const drawnEvents = first.drawn.received.filter((e) => e.sessionId === sessionId);
    expect(drawnEvents).toHaveLength(lineCount(GRID));
    expect(drawnEvents.reduce((sum, e) => sum + e.data.move.boxes.length, 0)).toBe(GRID * GRID);

    const final = first.state.last()!.public;
    expect(final.boxes.every((owner) => owner !== null)).toBe(true);
    const results = await prisma.gameResult.findMany({ where: { sessionId } });
    expect(results).toHaveLength(count);
    expect(results.reduce((sum, r) => sum + r.score, 0)).toBe(GRID * GRID);
    for (const r of results) expect(r.score).toBe(final.players.find((p) => p.id === r.userId)!.boxes);
    const winners = results.filter((r) => r.outcome === 'WIN').map((r) => r.userId).sort();
    expect(winners).toEqual([...final.winnerIds].sort());

    const stats = await prisma.playerGameStats.findMany({ where: { gameId: 'squares' } });
    expect(stats).toHaveLength(count);
    for (const s of stats) expect(s.bestScore).toBe(results.find((r) => r.userId === s.userId)!.score);

    const detail = await second.player.api.get<HistoryDetailDto>(`/api/history/${sessionId}`);
    expect(detail.status).toBe(200);
    const summary = detail.body.summary as unknown as SquaresSummary;
    expect(summary).toMatchObject({ gridSize: GRID, moveCount: lineCount(GRID) });
    expect(summary.boxes).toEqual(final.boxes);
  });
});

describe('Connect Square sessions', () => {
  it('a player who reconnects gets the board as it is', async () => {
    const { sessionId, tracked } = await startSession(2);
    const [first, second] = tracked as [Tracked, Tracked];
    const v = first.state.last()!.version;
    await emitOk(first.player.socket, 'squares:line:draw', { sessionId, requestId: requestId(), expectedVersion: v, payload: { line: 5 } });
    await second.state.next((s) => s.version === v + 1);

    second.player.socket.disconnect();
    second.player.socket = await connectSocket(server.url, second.player.auth.accessToken);
    const again = track(second.player);
    await emitOk(second.player.socket, 'session:subscribe', { sessionId });
    const sync = await again.state.next((s) => s.sessionId === sessionId);
    expect(sync.public.lines[5]).toBe(first.player.id);
    expect(sync.public.currentPlayerId).toBe(second.player.id);
  });

  it('a rematch starts a fresh board with the other player moving first', async () => {
    const { room, sessionId, tracked } = await startSession(2);
    await playToCompletion(sessionId, tracked);
    for (const t of tracked) await t.ended.next((e) => e.sessionId === sessionId);

    const votes = await Promise.all(tracked.map((t) => t.player.api.post<RematchResultDto>(`/api/rooms/${room.id}/rematch`)));
    const started = votes.map((v) => v.body).find((b) => b.status === 'started');
    expect(started).toBeDefined();
    const next = started!.status === 'started' ? started!.sessionId : '';
    await subscribe(tracked, next);
    const sync = tracked[0]!.state.last()!;
    expect(sync.sessionId).toBe(next);
    expect(sync.public).toMatchObject({ moveCount: 0, currentPlayerId: tracked[1]!.player.id });
  });
});
