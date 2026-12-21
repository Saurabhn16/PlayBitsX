import type { BingoNumberCalledEvent, BingoStateSync } from '@bitlobby/contracts/games/bingo';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { gameSessionService } from '../../src/core/game-sessions/game-session.service';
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

async function playingSession() {
  players = await Promise.all([createPlayer(server), createPlayer(server)]);
  const [host, guest] = players as [TestPlayer, TestPlayer];
  const hostState = new EventRecorder<BingoStateSync>(host.socket, 'bingo:game:state');
  const room = await setupRoom(players);
  const { sessionId } = (await host.api.post(`/api/rooms/${room.id}/start`)).body;
  for (const p of players) await emitOk(p.socket, 'session:subscribe', { sessionId });
  await emitOk(host.socket, 'bingo:game:start', { sessionId, requestId: requestId() });
  const playing = await hostState.next((s) => s.public.phase === 'PLAYING');
  return { host, guest, sessionId, hostState, version: playing.version };
}

describe('game runtime concurrency', () => {
  it('applies exactly one of many concurrent calls from the current player', async () => {
    const { host, sessionId, version } = await playingSession();
    const acks = await Promise.all(
      [1, 2, 3, 4, 5, 6, 7, 8].map((number) =>
        emitAck(host.socket, 'bingo:number:call', { sessionId, requestId: requestId(), payload: { number } }),
      ),
    );
    expect(acks.filter((a) => a.ok)).toHaveLength(1);
    expect(acks.filter((a) => !a.ok).every((a) => !a.ok && a.error.code === 'NOT_YOUR_TURN')).toBe(true);
    expect(await prisma.calledNumber.count({ where: { sessionId } })).toBe(1);
    expect((await prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId } })).stateVersion).toBe(version + 1);
  });

  it('is idempotent per requestId, including concurrent retries', async () => {
    const { host, sessionId } = await playingSession();
    const id = requestId();
    const envelope = { sessionId, requestId: id, payload: { number: 9 } };
    const [a, b] = await Promise.all([
      emitAck(host.socket, 'bingo:number:call', envelope),
      emitAck(host.socket, 'bingo:number:call', envelope),
    ]);
    const retry = await emitAck(host.socket, 'bingo:number:call', envelope);
    const acks = [a, b, retry];
    expect(acks.every((x) => x.ok)).toBe(true);
    expect(acks.filter((x) => x.ok && x.data.duplicate === false)).toHaveLength(1);
    expect(await prisma.gameAction.count({ where: { sessionId, requestId: id } })).toBe(1);
    expect(await prisma.calledNumber.count({ where: { sessionId } })).toBe(1);
  });

  it('rejects a stale expectedVersion and pushes fresh state to the caller', async () => {
    const { host, guest, sessionId, version } = await playingSession();
    await emitOk(host.socket, 'bingo:number:call', { sessionId, requestId: requestId(), expectedVersion: version, payload: { number: 4 } });
    const guestState = new EventRecorder<BingoStateSync>(guest.socket, 'bingo:game:state');
    const stale = await emitAck(guest.socket, 'bingo:number:call', {
      sessionId,
      requestId: requestId(),
      expectedVersion: version,
      payload: { number: 5 },
    });
    expect(stale).toMatchObject({ ok: false, error: { code: 'STALE_STATE', details: { currentVersion: version + 1 } } });
    expect((await guestState.nextNew()).version).toBe(version + 1);
  });

  it('rejects envelopes and payloads that fail validation', async () => {
    const { host, sessionId } = await playingSession();
    expect(await emitAck(host.socket, 'bingo:number:call', { sessionId, payload: { number: 3 } })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_FAILED' },
    });
    expect(
      await emitAck(host.socket, 'bingo:number:call', { sessionId, requestId: requestId(), payload: { number: 30 } }),
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
  });

  it('fires turn deadlines through the same pipeline and ignores stale timers', async () => {
    const { guest, sessionId, version } = await playingSession();
    const called = new EventRecorder<BingoNumberCalledEvent>(guest.socket, 'bingo:number:called');

    // A timer armed for an older version is ignored.
    await gameSessionService.fireDeadline(sessionId, version - 1, { type: 'TURN_TIMEOUT' });
    expect(await prisma.calledNumber.count({ where: { sessionId } })).toBe(0);

    // Expire the current turn, then let the platform resume timers as on restart.
    await prisma.bingoGame.update({ where: { sessionId }, data: { phaseDeadlineAt: new Date(Date.now() - 5_000) } });
    expect(await gameSessionService.resumeActiveSessions()).toBe(1);
    const auto = await called.next();
    expect(auto.data.call).toMatchObject({ auto: true, sequence: 1 });
    const action = await prisma.gameAction.findFirstOrThrow({ where: { sessionId, type: 'TURN_TIMEOUT' } });
    expect(action.actorId).toBeNull();
  });
});
