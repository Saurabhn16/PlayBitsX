import type { HistoryDetailDto, SessionEndedPayload, SessionStartedPayload } from '@bitlobby/contracts';
import { LUDO_HOME, type LudoMoveMadeEvent, type LudoStateSync, type LudoSummary } from '@bitlobby/contracts/games/ludo';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RunningServer } from '../../src/server';
import {
  closeAll,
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
  state: EventRecorder<LudoStateSync>;
  moves: EventRecorder<LudoMoveMadeEvent>;
  ended: EventRecorder<SessionEndedPayload>;
  started: EventRecorder<SessionStartedPayload>;
}

const track = (player: TestPlayer): Tracked => ({
  player,
  state: new EventRecorder(player.socket, 'ludo:game:state'),
  moves: new EventRecorder(player.socket, 'ludo:move:made'),
  ended: new EventRecorder(player.socket, 'session:ended'),
  started: new EventRecorder(player.socket, 'session:started'),
});

async function startSession(count: number, config: Record<string, unknown> = {}) {
  players = await Promise.all(Array.from({ length: count }, () => createPlayer(server)));
  const tracked = players.map(track);
  const room = await setupRoom(players, { turnTimeLimitSeconds: 60, ...config }, count, 'ludo');
  const start = await players[0]!.api.post<{ sessionId: string }>(`/api/rooms/${room.id}/start`);
  expect(start.status).toBe(201);
  const { sessionId } = start.body;
  for (const t of tracked) expect((await t.started.next()).sessionId).toBe(sessionId);
  for (const t of tracked) {
    await emitOk(t.player.socket, 'session:subscribe', { sessionId });
    await t.state.next((s) => s.sessionId === sessionId);
  }
  return { room, sessionId, tracked };
}

/** The current player rolls, or moves their most advanced legal token, one action at a time. */
async function step(sessionId: string, tracked: Tracked[]) {
  const watcher = tracked[0]!;
  const latest = watcher.state.last()!;
  const { currentPlayerId, turnPhase, legalTokens, players: racers } = latest.public;
  const current = tracked.find((t) => t.player.id === currentPlayerId)!;
  const tokens = racers.find((p) => p.id === currentPlayerId)!.tokens;
  const token = legalTokens.reduce((best, t) => (tokens[t]! > tokens[best]! ? t : best), legalTokens[0] ?? 0);
  const send = () =>
    emitAck(current.player.socket, turnPhase === 'ROLL' ? 'ludo:dice:roll' : 'ludo:token:move', {
      sessionId,
      requestId: requestId(),
      expectedVersion: latest.version,
      payload: turnPhase === 'ROLL' ? {} : { token },
    });
  let ack = await send();
  // Players are limited to 10 actions a second; a bot playing flat out has to wait.
  while ((ack as { error?: { code?: string } }).error?.code === 'RATE_LIMITED') {
    await new Promise((r) => setTimeout(r, 150));
    ack = await send();
  }
  // The server may have played the only possible move first.
  if ((ack as { error?: { code?: string } }).error?.code === 'STALE_STATE') {
    await watcher.state.next((s) => s.version > latest.version);
    return;
  }
  expect(ack).toMatchObject({ ok: true, data: { version: latest.version + 1 } });
  await watcher.state.next((s) => s.version === latest.version + 1);
}

describe('Ludo', () => {
  it('plays a full 2-player game through the server and records results, stats and history', { timeout: 120_000 }, async () => {
    const { sessionId, tracked } = await startSession(2);
    const [first, second] = tracked as [Tracked, Tracked];

    const initial = second.state.last()!.public;
    expect(initial).toMatchObject({ phase: 'PLAYING', turnPhase: 'ROLL', currentPlayerId: first.player.id });
    expect(initial.players.map((p) => p.colour)).toEqual([0, 2]);

    const outOfTurn = await emitAck(second.player.socket, 'ludo:dice:roll', { sessionId, requestId: requestId(), payload: {} });
    expect(outOfTurn).toMatchObject({ ok: false, error: { code: 'NOT_YOUR_TURN' } });
    const early = await emitAck(first.player.socket, 'ludo:token:move', { sessionId, requestId: requestId(), payload: { token: 0 } });
    expect(early).toMatchObject({ ok: false, error: { code: 'ROLL_FIRST' } });

    let actions = 0;
    while (first.state.last()!.public.phase !== 'FINISHED') {
      await step(sessionId, tracked);
      expect(++actions).toBeLessThan(2000);
    }
    await first.ended.next((e) => e.sessionId === sessionId);

    const final = first.state.last()!.public;
    const winner = final.players.find((p) => p.id === final.winnerIds[0])!;
    expect(winner.tokens).toEqual([LUDO_HOME, LUDO_HOME, LUDO_HOME, LUDO_HOME]);
    expect(final.finishOrder).toEqual([winner.id]);
    const moves = first.moves.received.filter((e) => e.sessionId === sessionId).map((e) => e.data.move);
    expect(moves.every((m) => m.roll >= 1 && m.roll <= 6)).toBe(true);
    expect(moves.length).toBe(final.moveCount);
    expect(moves.filter((m) => m.playerId === winner.id && m.to === LUDO_HOME)).toHaveLength(4);

    const results = await prisma.gameResult.findMany({ where: { sessionId } });
    expect(results.map((r) => [r.userId, r.placement, r.outcome]).sort()).toEqual(
      final.players.map((p) => [p.id, p.id === winner.id ? 1 : 2, p.id === winner.id ? 'WIN' : 'LOSS']).sort(),
    );
    for (const r of results) expect(r.score).toBe(final.players.find((p) => p.id === r.userId)!.captures);
    expect(await prisma.ludoMove.count({ where: { sessionId } })).toBe(final.moveCount);

    const detail = await second.player.api.get<HistoryDetailDto>(`/api/history/${sessionId}`);
    expect(detail.status).toBe(200);
    const summary = detail.body.summary as unknown as LudoSummary;
    expect(summary).toMatchObject({ finishOrder: [winner.id], moveCount: final.moveCount });
    expect(summary.tokens[winner.id]).toEqual(winner.tokens);
  });

  it('plays the only possible move by itself when the player does not', { timeout: 60_000 }, async () => {
    const { sessionId, tracked } = await startSession(2);
    const watcher = tracked[0]!;
    // Roll until someone gets a 6 with every token in base: one choice only.
    while (watcher.state.last()!.public.turnPhase === 'ROLL') await step(sessionId, tracked);
    const waiting = watcher.state.last()!;
    expect(waiting.public.autoMoveAt).not.toBeNull();
    const moved = await watcher.state.next((s) => s.version > waiting.version, 5_000);
    expect(moved.public.lastMove).toMatchObject({ kind: 'ONLY_MOVE', roll: 6, from: -1, to: 0, bonus: true });
    expect(moved.public.currentPlayerId).toBe(waiting.public.currentPlayerId);
  });
});
