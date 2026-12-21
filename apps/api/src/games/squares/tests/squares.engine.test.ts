import { boxCount, boxEdges, boxesOfLine, lineCount, SquaresEvents } from '@bitlobby/contracts/games/squares';
import { GameRegistry } from '@bitlobby/game-sdk';
import { describe, expect, it } from 'vitest';
import { squaresEngine } from '../squares.engine';
import { squaresEventBindings } from '../squares.events';
import { squaresGame } from '../squares.module';
import { boxesOf, openLines, safeLines } from '../squares.rules';
import { FIRST_TURN_GRACE_MS, MAX_CONSECUTIVE_TIMEOUTS, type SquaresState } from '../squares.types';
import { act, ctxAt, draw, newGame, player, seeded, system, T0 } from './helpers';

// 3×3 grid: horizontal lines 0–11 (rows of 3), vertical lines 12–23 (rows of 4).
// Box 0 (top-left) = top 0, bottom 3, left 12, right 13.

describe('board geometry', () => {
  it('every box has 4 distinct edges, and each line borders exactly the boxes that list it', () => {
    for (let n = 3; n <= 7; n++) {
      const owners = new Map<number, number[]>();
      for (let box = 0; box < boxCount(n); box++) {
        const edges = boxEdges(n, box);
        expect(new Set(edges).size).toBe(4);
        for (const e of edges) owners.set(e, [...(owners.get(e) ?? []), box]);
      }
      for (let line = 0; line < lineCount(n); line++) {
        expect(boxesOfLine(n, line).sort()).toEqual((owners.get(line) ?? []).sort());
        expect([1, 2]).toContain(boxesOfLine(n, line).length);
      }
    }
  });
});

describe('Connect Square engine', () => {
  it('picks the grid by player count unless the room set one, and gives the first turn extra time', () => {
    expect(newGame(2).state.gridSize).toBe(4);
    expect(newGame(3).state.gridSize).toBe(5);
    expect(newGame(4, { config: { gridSize: 7 } }).state.gridSize).toBe(7);
    const { state } = newGame(2, { config: { turnTimeLimitSeconds: 30 } });
    expect(state.turnDeadlineAt).toBe(T0 + 30_000 + FIRST_TURN_GRACE_MS);
  });

  it('rotates the first player with each rematch', () => {
    expect(newGame(3, { matchNumber: 1 }).state.turnIndex).toBe(0);
    expect(newGame(3, { matchNumber: 2 }).state.turnIndex).toBe(1);
    expect(newGame(3, { matchNumber: 4 }).state.turnIndex).toBe(0);
  });

  it('enforces turns, lines on the board and no repeats; a line without a box passes the turn', () => {
    const { state } = newGame(2, { config: { gridSize: 3 } });
    expect(() => act(state, { type: 'DRAW_LINE', line: 0 }, player('p2'))).toThrow('NOT_YOUR_TURN');
    expect(() => act(state, { type: 'DRAW_LINE', line: lineCount(3) }, player('p1'))).toThrow('INVALID_LINE');
    const s1 = draw(state, 0).state;
    expect(squaresEngine.getPublicState(s1).currentPlayerId).toBe('p2');
    expect(() => act(s1, { type: 'DRAW_LINE', line: 0 }, player('p2'))).toThrow('LINE_TAKEN');
    expect(() => act(s1, { type: 'DRAW_LINE', line: 1 }, system)).toThrow('FORBIDDEN_ACTION');
  });

  it('completing a box claims it and keeps the turn; two boxes with one line score two', () => {
    let { state } = newGame(2, { config: { gridSize: 3 } });
    // p1: 0, p2: 3, p1: 12 → p2 closes box 0 with 13.
    for (const line of [0, 3, 12]) state = draw(state, line).state;
    const closing = draw(state, 13);
    expect(closing.events[0]).toMatchObject({ type: 'LINE_DRAWN', playerId: 'p2', boxes: [0], nextPlayerId: 'p2' });
    expect(squaresEngine.getPublicState(closing.state)).toMatchObject({ currentPlayerId: 'p2', chain: 1 });
    expect(squaresEngine.getPublicState(closing.state).boxes[0]).toBe('p2');

    // Box 1 = top 1, bottom 4, left 13 (drawn), right 14. Box 1 and box 0's neighbour share 13 already.
    state = closing.state;
    for (const line of [1, 4]) state = draw(state, line).state; // p2: 1 (no box → p1), p1: 4 (no box → p2)
    const s = draw(state, 14); // p2 closes box 1
    expect(s.events[0]).toMatchObject({ boxes: [1] });
    // One line that closes two boxes at once: boxes 3 and 4 share vertical line 17.
    let t: SquaresState = s.state;
    // Box 3 = top 3, bottom 6, left 16, right 17; box 4 = top 4, bottom 7, left 17, right 18.
    // With their other six sides drawn (3 and 4 already are), the shared side 17 closes both.
    for (const line of [6, 15, 16, 7, 18]) t = draw(t, line).state;
    const scorer = t.players[t.turnIndex]!.id;
    const before = boxesOf(t, scorer);
    const double = draw(t, 17);
    expect(double.events[0]).toMatchObject({ boxes: [3, 4], playerId: scorer, nextPlayerId: scorer });
    expect(boxesOf(double.state, scorer)).toBe(before + 2);
  });

  it('random games always fill the board, hand out every box and crown the most boxes', () => {
    for (let n = 3; n <= 7; n++) {
      for (const players of [2, 3, 4]) {
        const random = seeded(n * 10 + players);
        let { state } = newGame(players, { config: { gridSize: n } });
        let moves = 0;
        while (state.phase === 'PLAYING') {
          const open = openLines(state);
          state = draw(state, open[Math.floor(random() * open.length)]!).state;
          if (++moves > lineCount(n)) throw new Error('game did not terminate');
        }
        expect(moves).toBe(lineCount(n));
        const pub = squaresEngine.getPublicState(state);
        expect(pub.boxes.every((owner) => owner !== null)).toBe(true);
        expect(pub.players.reduce((sum, p) => sum + p.boxes, 0)).toBe(n * n);
        const best = Math.max(...pub.players.map((p) => p.boxes));
        expect(state.winnerIds.sort()).toEqual(pub.players.filter((p) => p.boxes === best).map((p) => p.id).sort());
        const results = squaresEngine.calculateResults(state);
        expect(results.standings[0]!.placement).toBe(1);
        expect(results.standings.filter((s) => s.outcome === 'WIN').length).toBe(state.winnerIds.length);
      }
    }
  });

  it('a timed-out turn draws a line that gives no box away when one exists', () => {
    const { state } = newGame(2, { config: { gridSize: 3, turnTimeLimitSeconds: 10 } });
    let s = state;
    for (const line of [0, 3]) s = draw(s, line).state; // box 0 has two sides
    const deadline = s.turnDeadlineAt!;
    expect(() => act(s, { type: 'TURN_TIMEOUT' }, system, ctxAt(deadline - 5_000))).toThrow('DEADLINE_NOT_REACHED');
    const safe = new Set(safeLines(s));
    expect(safe.has(12)).toBe(false);
    const t = act(s, { type: 'TURN_TIMEOUT' }, system, ctxAt(deadline, seeded(3)));
    const drawn = t.events[0]!;
    expect(drawn).toMatchObject({ type: 'LINE_DRAWN', auto: true });
    expect(drawn.type === 'LINE_DRAWN' && safe.has(drawn.line)).toBe(true);
  });

  it('forfeits a player after repeated timeouts and ends a 2-player game', () => {
    let { state } = newGame(2, { config: { gridSize: 5, turnTimeLimitSeconds: 10 } });
    let now = T0;
    let forfeited = false;
    for (let i = 0; i < 20 && state.phase === 'PLAYING'; i++) {
      if (state.players[state.turnIndex]!.id === 'p1') {
        now = state.turnDeadlineAt!;
        const t = act(state, { type: 'TURN_TIMEOUT' }, system, ctxAt(now, seeded(i)));
        forfeited ||= t.events.some((e) => e.type === 'PLAYER_FORFEITED' && e.playerId === 'p1');
        state = t.state;
      } else {
        state = draw(state, safeLines(state)[0] ?? openLines(state)[0]!, now).state;
      }
    }
    expect(forfeited).toBe(true);
    expect(state.players.find((p) => p.id === 'p1')!.consecutiveTimeouts).toBe(MAX_CONSECUTIVE_TIMEOUTS);
    expect(state).toMatchObject({ phase: 'FINISHED', finishReason: 'LAST_PLAYER_STANDING', winnerIds: ['p2'] });
  });

  it('a player who leaves on their turn passes it on; the last player standing wins', () => {
    const { state } = newGame(3, { config: { gridSize: 3 } });
    const left = squaresEngine.removePlayer(state, 'p1', ctxAt(T0 + 1000));
    expect(squaresEngine.getPublicState(left.state).currentPlayerId).toBe('p2');
    const end = squaresEngine.removePlayer(left.state, 'p2', ctxAt(T0 + 2000));
    expect(end.state).toMatchObject({ phase: 'FINISHED', winnerIds: ['p3'], finishReason: 'LAST_PLAYER_STANDING' });
  });

  it('restores saved state, recomputing box owners from the moves', () => {
    let { state } = newGame(2, { config: { gridSize: 3 } });
    for (const line of [0, 3, 12, 13]) state = draw(state, line).state;
    const tampered = JSON.parse(JSON.stringify(state)) as SquaresState;
    tampered.moves[3]!.boxes = [];
    tampered.moves[0]!.boxes = [5];
    const restored = squaresEngine.restoreState(tampered);
    expect(restored.moves.map((m) => m.boxes)).toEqual([[], [], [], [0]]);
    expect(() => squaresEngine.restoreState({ ...state, schemaVersion: 99 })).toThrow(/schema version/);
    expect(() => squaresEngine.restoreState({ ...state, moves: [...state.moves, state.moves[0]] })).toThrow();
  });
});

describe('Connect Square module', () => {
  it('registers as a 2–4 player game with valid defaults', () => {
    const registry = new GameRegistry();
    registry.register(squaresGame);
    const def = registry.get('squares');
    expect([def.minPlayers, def.maxPlayers]).toEqual([2, 4]);
    expect(def.configuration.schema.parse({})).toEqual(def.configuration.defaults);
    expect(() => def.configuration.schema.parse({ gridSize: 9 })).toThrow();
  });

  it('parses the draw payload and emits namespaced events', () => {
    const { inbound } = squaresEventBindings;
    expect(Object.keys(inbound)).toEqual([SquaresEvents.lineDraw]);
    expect(inbound[SquaresEvents.lineDraw]!.parse({ line: 5 })).toEqual({ type: 'DRAW_LINE', line: 5 });
    expect(() => inbound[SquaresEvents.lineDraw]!.parse({ line: -1 })).toThrow();
    expect(() => inbound[SquaresEvents.lineDraw]!.parse({ line: '5' })).toThrow();
    const { state } = newGame(2, { config: { gridSize: 3 } });
    const t = draw(state, 0);
    const emissions = t.events.flatMap((e) => squaresEventBindings.outbound(e, t.state));
    expect(emissions).toEqual([
      { event: SquaresEvents.lineDrawn, to: 'session', payload: expect.objectContaining({ nextPlayerId: 'p2' }) },
    ]);
  });
});
