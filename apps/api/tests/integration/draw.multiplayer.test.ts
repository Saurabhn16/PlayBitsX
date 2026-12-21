import type { RelayMessageDto, RelaySyncDto, SessionEndedPayload, SessionStartedPayload } from '@bitlobby/contracts';
import type { DrawFeedEvent, DrawStateSync } from '@bitlobby/contracts/games/draw';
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Draw & Guess', () => {
  it('relays the drawer’s strokes, scores guesses without leaking the word, saves the drawing and records results', async () => {
    players = await Promise.all([createPlayer(server), createPlayer(server), createPlayer(server)]);
    const tracked = players.map((player) => ({
      player,
      state: new EventRecorder<DrawStateSync>(player.socket, 'draw:game:state'),
      feed: new EventRecorder<DrawFeedEvent>(player.socket, 'draw:feed:message'),
      strokes: new EventRecorder<RelayMessageDto>(player.socket, 'draw:canvas:stroke'),
      ended: new EventRecorder<SessionEndedPayload>(player.socket, 'session:ended'),
      started: new EventRecorder<SessionStartedPayload>(player.socket, 'session:started'),
    }));
    const room = await setupRoom(players, { rounds: 2, drawSeconds: 60 }, 3, 'draw');
    const { body } = await players[0]!.api.post<{ sessionId: string }>(`/api/rooms/${room.id}/start`);
    const { sessionId } = body;
    for (const t of tracked) {
      await t.started.next();
      await emitOk(t.player.socket, 'session:subscribe', { sessionId });
      await t.state.next((s) => s.sessionId === sessionId);
    }
    const [drawer, guesser, other] = tracked as [typeof tracked[0], typeof tracked[0], typeof tracked[0]];
    expect(drawer.state.last()!.public).toMatchObject({ phase: 'CHOOSING', drawerId: drawer.player.id, turnsTotal: 6 });
    const choices = drawer.state.last()!.private!.choices;
    expect(choices).toHaveLength(3);
    expect(guesser.state.last()!.private!.choices).toEqual([]);

    let v = drawer.state.last()!.version;
    await emitOk(drawer.player.socket, 'draw:word:choose', { sessionId, requestId: requestId(), expectedVersion: v, payload: { index: 0 } });
    const word = (await drawer.state.next((s) => s.version === v + 1)).private!.word!;
    expect(word).toBe(choices[0]!.word);
    const seen = await guesser.state.next((s) => s.version === v + 1);
    expect(seen.public.mask).toBe(word.replace(/[a-z0-9]/gi, '_'));
    expect(seen.private!.word).toBeNull();

    // Room chat is off while the game runs, so the word cannot leak through it.
    const chat = await emitAck(guesser.player.socket, 'chat:send', { roomId: room.id, body: 'psst' });
    expect(chat).toMatchObject({ ok: false, error: { code: 'CHAT_DISABLED' } });

    // Strokes: the drawer's reach everyone else; a guesser's are dropped.
    drawer.player.socket.emit('draw:canvas:stroke', { sessionId, data: { id: 1, c: 3, w: 1, p: [10, 10, 50, 50] } });
    drawer.player.socket.emit('draw:canvas:stroke', { sessionId, data: { id: 1, c: 3, w: 1, p: [90, 90] } });
    guesser.player.socket.emit('draw:canvas:stroke', { sessionId, data: { id: 7, c: 0, w: 0, p: [1, 1, 2, 2] } });
    const relayed = await other.strokes.next((m) => m.sessionId === sessionId && m.from === drawer.player.id);
    expect(relayed.data).toEqual({ id: 1, c: 3, w: 1, p: [10, 10, 50, 50] });
    await sleep(200);
    expect(drawer.strokes.received.filter((m) => m.from === guesser.player.id)).toHaveLength(0);
    const canvas = await emitOk<RelaySyncDto>(other.player.socket, 'session:relay:sync', { sessionId });
    expect(canvas.messages.map((m) => m.data)).toEqual([
      { id: 1, c: 3, w: 1, p: [10, 10, 50, 50] },
      { id: 1, c: 3, w: 1, p: [90, 90] },
    ]);

    v = guesser.state.last()!.version;
    await emitOk(guesser.player.socket, 'draw:guess:send', { sessionId, requestId: requestId(), expectedVersion: v, payload: { text: 'definitely not it' } });
    expect((await other.feed.next((f) => f.data.kind === 'guess')).data.text).toBe('definitely not it');
    v += 1;
    await guesser.state.next((s) => s.version === v);
    await emitOk(guesser.player.socket, 'draw:guess:send', { sessionId, requestId: requestId(), expectedVersion: v, payload: { text: word.toUpperCase() } });
    const correct = await other.feed.next((f) => f.data.kind === 'correct');
    expect(correct.data).toMatchObject({ playerId: guesser.player.id });
    expect(JSON.stringify(other.feed.received)).not.toContain(word);
    expect((await guesser.state.next((s) => s.version === v + 1)).private!.word).toBe(word);

    v = guesser.state.last()!.version;
    await emitOk(other.player.socket, 'draw:guess:send', { sessionId, requestId: requestId(), expectedVersion: v, payload: { text: word } });
    const reveal = await drawer.state.next((s) => s.public.phase === 'REVEAL');
    expect(reveal.public.word).toBe(word);

    // The closed canvas is saved into the turn.
    let saved = null;
    for (let i = 0; i < 40 && !saved?.drawing; i++) {
      saved = await prisma.drawTurn.findUnique({ where: { sessionId_turn: { sessionId, turn: 0 } } });
      if (!saved?.drawing) await sleep(100);
    }
    expect(saved!.drawing).toEqual({ items: [{ c: 3, w: 1, p: [10, 10, 50, 50, 90, 90] }] });

    // Two players leave: the game ends and results are recorded.
    expect((await other.player.api.post(`/api/sessions/${sessionId}/leave`)).status).toBeLessThan(300);
    expect((await guesser.player.api.post(`/api/sessions/${sessionId}/leave`)).status).toBeLessThan(300);
    await drawer.ended.next((e) => e.sessionId === sessionId);
    const results = await prisma.gameResult.findMany({ where: { sessionId }, orderBy: { placement: 'asc' } });
    expect(results).toHaveLength(3);
    const scores = Object.fromEntries(results.map((r) => [r.userId, r.score]));
    expect(scores[guesser.player.id]).toBeGreaterThan(100);
    expect(scores[drawer.player.id]).toBe(120);
  });
});
