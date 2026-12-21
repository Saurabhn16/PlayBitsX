import type { HistoryDetailDto, SessionEndedPayload, SessionStartedPayload } from '@bitlobby/contracts';
import type { ChessStateSync, ChessSummary } from '@bitlobby/contracts/games/chess';
import { Chess } from 'chess.js';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RunningServer } from '../../src/server';
import { closeAll, createPlayer, emitAck, emitOk, EventRecorder, prisma, requestId, resetDatabase, setupRoom, startTestServer, type TestPlayer } from './support/harness';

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
  state: EventRecorder<ChessStateSync>;
  ended: EventRecorder<SessionEndedPayload>;
  started: EventRecorder<SessionStartedPayload>;
}

async function startSession(config: Record<string, unknown>) {
  players = await Promise.all([createPlayer(server), createPlayer(server)]);
  const tracked: Tracked[] = players.map((player) => ({
    player,
    state: new EventRecorder(player.socket, 'chess:game:state'),
    ended: new EventRecorder(player.socket, 'session:ended'),
    started: new EventRecorder(player.socket, 'session:started'),
  }));
  const room = await setupRoom(players, config, 2, 'chess');
  const { body } = await players[0]!.api.post<{ sessionId: string }>(`/api/rooms/${room.id}/start`);
  for (const t of tracked) {
    await t.started.next();
    await emitOk(t.player.socket, 'session:subscribe', { sessionId: body.sessionId });
    await t.state.next((s) => s.sessionId === body.sessionId);
  }
  const white = tracked.find((t) => t.state.last()!.private!.colour === 'w')!;
  const black = tracked.find((t) => t !== white)!;
  return { sessionId: body.sessionId, white, black };
}

async function play(sessionId: string, side: Tracked, other: Tracked, san: string) {
  const board = new Chess(side.state.last()!.public.fen);
  const { from, to, promotion } = board.move(san);
  const v = side.state.last()!.version;
  await emitOk(side.player.socket, 'chess:piece:move', { sessionId, requestId: requestId(), expectedVersion: v, payload: { from, to, promotion } });
  await other.state.next((s) => s.version === v + 1);
  await side.state.next((s) => s.version === v + 1);
}

describe('Chess', () => {
  it('plays to checkmate through the server; results, history and PGN are recorded', async () => {
    const { sessionId, white, black } = await startSession({ colour: 'white', timeControl: '3+2' });
    expect(white.player.id).toBe(players[0]!.id);
    const wrong = await emitAck(black.player.socket, 'chess:piece:move', { sessionId, requestId: requestId(), payload: { from: 'e7', to: 'e5' } });
    expect(wrong).toMatchObject({ ok: false, error: { code: 'NOT_YOUR_TURN' } });
    const illegal = await emitAck(white.player.socket, 'chess:piece:move', { sessionId, requestId: requestId(), payload: { from: 'e2', to: 'e5' } });
    expect(illegal).toMatchObject({ ok: false, error: { code: 'ILLEGAL_MOVE' } });

    const moves = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'];
    for (const [i, san] of moves.entries()) await play(sessionId, i % 2 ? black : white, i % 2 ? white : black, san);
    await white.ended.next((e) => e.sessionId === sessionId);

    const final = white.state.last()!.public;
    expect(final).toMatchObject({ phase: 'FINISHED', finishReason: 'CHECKMATE', winnerIds: [white.player.id], check: true });
    expect(final.clocks!.w).toBeGreaterThan(170_000);
    const results = await prisma.gameResult.findMany({ where: { sessionId }, orderBy: { placement: 'asc' } });
    expect(results.map((r) => [r.userId, r.outcome])).toEqual([
      [white.player.id, 'WIN'],
      [black.player.id, 'LOSS'],
    ]);
    const detail = await black.player.api.get<HistoryDetailDto>(`/api/history/${sessionId}`);
    const summary = detail.body.summary as unknown as ChessSummary;
    expect(summary).toMatchObject({ result: '1-0', timeControl: '3+2', moves });
    expect(summary.pgn).toContain('4. Qxf7# 1-0');
  });

  it('a draw offer can be accepted, and casual games allow takebacks', async () => {
    const { sessionId, white, black } = await startSession({ colour: 'black', timeControl: 'none' });
    expect(black.player.id).toBe(players[0]!.id);
    await play(sessionId, white, black, 'd4');
    let v = white.state.last()!.version;
    await emitOk(white.player.socket, 'chess:takeback:request', { sessionId, requestId: requestId(), expectedVersion: v, payload: {} });
    await black.state.next((s) => s.public.takebackBy === white.player.id);
    v = black.state.last()!.version;
    await emitOk(black.player.socket, 'chess:takeback:respond', { sessionId, requestId: requestId(), expectedVersion: v, payload: { accept: true } });
    expect((await white.state.next((s) => s.version === v + 1)).public.moves).toEqual([]);

    v = white.state.last()!.version;
    await emitOk(white.player.socket, 'chess:draw:offer', { sessionId, requestId: requestId(), expectedVersion: v, payload: {} });
    await black.state.next((s) => s.public.drawOfferBy === white.player.id);
    v = black.state.last()!.version;
    await emitOk(black.player.socket, 'chess:draw:respond', { sessionId, requestId: requestId(), expectedVersion: v, payload: { accept: true } });
    await white.ended.next((e) => e.sessionId === sessionId);
    const results = await prisma.gameResult.findMany({ where: { sessionId } });
    expect(results.map((r) => r.outcome)).toEqual(['DRAW', 'DRAW']);
    const stats = await prisma.playerGameStats.findMany({ where: { gameId: 'chess' } });
    expect(stats.map((s) => s.draws)).toEqual([1, 1]);
  });
});
