import { LUDO_BASE, LUDO_HOME, LudoEvents, ludoTarget, trackSquare } from '@bitlobby/contracts/games/ludo';
import { GameRegistry } from '@bitlobby/game-sdk';
import { describe, expect, it } from 'vitest';
import { ludoEngine } from '../ludo.engine';
import { ludoEventBindings } from '../ludo.events';
import { ludoGame } from '../ludo.module';
import { FIRST_TURN_GRACE_MS, MAX_CONSECUTIVE_TIMEOUTS, ONLY_MOVE_DELAY_MS } from '../ludo.types';
import { act, ctxAt, dice, move, newGame, player, roll, system, T0, withTokens } from './helpers';

const B = LUDO_BASE;

describe('board geometry', () => {
  it('maps each colour onto its own start square and keeps home columns off the track', () => {
    expect([0, 1, 2, 3].map((c) => trackSquare(c, 0))).toEqual([0, 13, 26, 39]);
    expect(trackSquare(3, 50)).toBe(37);
    expect(trackSquare(0, 51)).toBeNull();
    expect(trackSquare(0, B)).toBeNull();
  });

  it('needs a 6 to leave base and an exact roll to reach home, unless overshoot bounces', () => {
    expect(ludoTarget(B, 5, false)).toBeNull();
    expect(ludoTarget(B, 6, false)).toBe(0);
    expect(ludoTarget(53, 3, false)).toBe(LUDO_HOME);
    expect(ludoTarget(53, 4, false)).toBeNull();
    expect(ludoTarget(53, 5, true)).toBe(54);
    expect(ludoTarget(LUDO_HOME, 1, true)).toBeNull();
  });
});

describe('setup', () => {
  it('seats 2 players in opposite corners, everyone in base, and rotates the first roller by match', () => {
    const { state } = newGame(2);
    expect(state.players.map((p) => p.colour)).toEqual([0, 2]);
    expect(state.players.every((p) => p.tokens.every((t) => t === B))).toBe(true);
    expect(state.turnPhase).toBe('ROLL');
    expect(state.turnDeadlineAt).toBe(T0 + 30_000 + FIRST_TURN_GRACE_MS);
    expect(newGame(3).state.players.map((p) => p.colour)).toEqual([0, 1, 2]);
    expect(newGame(3, { matchNumber: 2 }).state.turnIndex).toBe(1);
  });
});

describe('turns', () => {
  it('passes the turn when the roll moves nothing', () => {
    const { state } = newGame(2);
    const { state: next, events } = roll(state, 4);
    expect(next.turnIndex).toBe(1);
    expect(next.moves.at(-1)).toMatchObject({ roll: 4, token: null, noMove: 'NO_MOVE', bonus: false });
    expect(events.map((e) => e.type)).toEqual(['DICE_ROLLED', 'MOVE_MADE']);
  });

  it('plays the only possible move by itself after a short delay, and a 6 rolls again', () => {
    const { state } = newGame(2);
    const rolled = roll(state, 6).state;
    expect(rolled.turnPhase).toBe('MOVE');
    expect(rolled.autoMoveAt).toBe(T0 + ONLY_MOVE_DELAY_MS);
    expect(ludoEngine.getNextDeadline!(rolled)).toEqual({ at: T0 + ONLY_MOVE_DELAY_MS, action: { type: 'AUTO_MOVE' } });
    expect(() => act(rolled, { type: 'AUTO_MOVE' }, system, ctxAt(T0))).toThrow('DEADLINE_NOT_REACHED');

    const moved = act(rolled, { type: 'AUTO_MOVE' }, system, ctxAt(T0 + ONLY_MOVE_DELAY_MS)).state;
    expect(moved.players[0]!.tokens).toEqual([0, B, B, B]);
    expect(moved.moves.at(-1)).toMatchObject({ kind: 'ONLY_MOVE', bonus: true });
    expect(moved.turnIndex).toBe(0);
    expect(moved.turnPhase).toBe('ROLL');
  });

  it('waits for a choice when tokens stand on different squares', () => {
    const state = withTokens(newGame(2).state, { p1: [5, 12, B, B] });
    const rolled = roll(state, 3).state;
    expect(rolled.autoMoveAt).toBeNull();
    expect(ludoEngine.getPublicState(rolled).legalTokens).toEqual([0, 1]);
    expect(move(rolled, 1).state.players[0]!.tokens).toEqual([5, 15, B, B]);
  });

  it('ends the turn on a third 6 in a row', () => {
    let state = withTokens(newGame(2).state, { p1: [10, 20, B, B] });
    state = move(roll(state, 6).state, 0).state;
    state = move(roll(state, 6).state, 0).state;
    expect(state.turnIndex).toBe(0);
    const third = roll(state, 6).state;
    expect(third.moves.at(-1)).toMatchObject({ noMove: 'THREE_SIXES', bonus: false });
    expect(third.turnIndex).toBe(1);
    expect(third.sixes).toBe(0);
  });

  it('rejects out-of-turn, out-of-phase and illegal actions', () => {
    const state = withTokens(newGame(2).state, { p1: [5, B, B, B] });
    expect(() => act(state, { type: 'ROLL' }, player('p2'))).toThrow('NOT_YOUR_TURN');
    expect(() => act(state, { type: 'MOVE', token: 0 }, player('p1'))).toThrow('ROLL_FIRST');
    const rolled = roll(state, 3).state;
    expect(() => act(rolled, { type: 'ROLL' }, player('p1'))).toThrow('ALREADY_ROLLED');
    expect(() => act(rolled, { type: 'MOVE', token: 1 }, player('p1'))).toThrow('ILLEGAL_MOVE');
    expect(() => act(rolled, { type: 'TURN_TIMEOUT' }, player('p1'))).toThrow('FORBIDDEN_ACTION');
  });
});

describe('captures', () => {
  // p1 is red (starts on square 0), p2 is yellow (starts on square 26).
  it('sends a rival token back to base and gives another roll', () => {
    let state = withTokens(newGame(2).state, { p1: [30, B, B, B], p2: [0, B, B, B] });
    state = { ...state, turnIndex: 1 };
    const { state: next } = move(roll(state, 4).state, 0);
    expect(next.players[0]!.tokens[0]).toBe(B);
    expect(next.players[1]!.captures).toBe(1);
    expect(next.moves.at(-1)!.captured).toEqual([{ playerId: 'p1', token: 0, from: 30 }]);
    expect(next.turnIndex).toBe(1);
  });

  it('cannot capture on a star or start square', () => {
    let state = withTokens(newGame(2).state, { p1: [34, B, B, B], p2: [4, 9, B, B] });
    state = { ...state, turnIndex: 1 };
    const next = move(roll(state, 4).state, 0).state;
    expect(next.players[0]!.tokens[0]).toBe(34);
    expect(next.turnIndex).toBe(0);
  });

  it('gives no bonus roll for a capture when the host turned that off', () => {
    let state = withTokens(newGame(2, { config: { captureBonus: false } }).state, { p1: [30, B, B, B], p2: [0, 40, B, B] });
    state = { ...state, turnIndex: 1 };
    expect(move(roll(state, 4).state, 0).state.turnIndex).toBe(0);
  });
});

describe('finishing', () => {
  it('ranks every player in full games and ends when one racer is left', () => {
    let state = withTokens(newGame(3).state, { p1: [LUDO_HOME, LUDO_HOME, LUDO_HOME, 53], p2: [20, B, B, B], p3: [40, 2, B, B] });
    state = move(roll(state, 3).state, 3).state;
    expect(state.phase).toBe('PLAYING');
    expect(state.players[0]!.status).toBe('FINISHED');
    expect(state.finishOrder).toEqual(['p1']);
    expect(state.turnIndex).toBe(1);

    state = withTokens(state, { p2: [LUDO_HOME, LUDO_HOME, LUDO_HOME, 55] });
    const { state: done, events } = move(roll(state, 1).state, 3);
    expect(done.phase).toBe('FINISHED');
    expect(done.finishReason).toBe('ALL_HOME');
    expect(done.winnerIds).toEqual(['p1']);
    expect(events.at(-1)).toMatchObject({ type: 'GAME_FINISHED', winnerIds: ['p1'] });
    expect(ludoEngine.calculateResults(done).standings.map((s) => [s.playerId, s.placement, s.outcome])).toEqual([
      ['p1', 1, 'WIN'],
      ['p2', 2, 'LOSS'],
      ['p3', 3, 'LOSS'],
    ]);
  });

  it('ends at the first finisher in a quick game, ranking the rest by progress', () => {
    const state = withTokens(newGame(3, { config: { quickGame: true } }).state, {
      p1: [LUDO_HOME, LUDO_HOME, LUDO_HOME, 50],
      p2: [10, B, B, B],
      p3: [30, 5, B, B],
    });
    const done = move(roll(state, 6).state, 3).state;
    expect(done.finishReason).toBe('QUICK_GAME');
    expect(ludoEngine.calculateResults(done).standings.map((s) => [s.playerId, s.placement])).toEqual([
      ['p1', 1],
      ['p3', 2],
      ['p2', 3],
    ]);
  });
});

describe('timeouts and leaving', () => {
  it('rolls and moves the most advanced token for an absent player; 3 in a row forfeit', () => {
    let state = withTokens(newGame(3).state, { p1: [3, 17, B, B] });
    const at = state.turnDeadlineAt!;
    const { state: next } = act(state, { type: 'TURN_TIMEOUT' }, system, ctxAt(at, dice(2)));
    expect(next.players[0]!.tokens).toEqual([3, 19, B, B]);
    expect(next.moves.at(-1)!.kind).toBe('TIMEOUT');
    expect(next.players[0]!.consecutiveTimeouts).toBe(1);

    state = { ...next, turnIndex: 0, players: next.players.map((p, i) => (i === 0 ? { ...p, consecutiveTimeouts: MAX_CONSECUTIVE_TIMEOUTS - 1 } : p)) };
    const out = act(state, { type: 'TURN_TIMEOUT' }, system, ctxAt(state.turnDeadlineAt!, dice(4))).state;
    expect(out.players[0]!.status).toBe('FORFEITED');
    expect(out.phase).toBe('PLAYING');
    expect(out.turnIndex).toBe(1);
  });

  it('a player who leaves forfeits; the last racer wins', () => {
    const { state } = newGame(2);
    const { state: done, events } = ludoEngine.removePlayer(state, 'p1', ctxAt(T0));
    expect(done.phase).toBe('FINISHED');
    expect(done.winnerIds).toEqual(['p2']);
    expect(events.map((e) => e.type)).toEqual(['PLAYER_FORFEITED', 'GAME_FINISHED']);
  });
});

describe('module', () => {
  it('restores a snapshot, maps events and registers with the SDK', () => {
    const state = move(roll(withTokens(newGame(2).state, { p1: [5, 12, B, B] }), 3).state, 0).state;
    expect(ludoEngine.restoreState!(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(() => ludoEngine.restoreState!({ ...state, schemaVersion: 99 })).toThrow('schema version');

    const rolled = roll(newGame(2).state, 6);
    expect(ludoEventBindings.outbound(rolled.events[0]!, rolled.state)[0]!.event).toBe(LudoEvents.diceRolled);
    expect(ludoEventBindings.inbound[LudoEvents.move]!.parse({ token: 2 })).toEqual({ type: 'MOVE', token: 2 });
    expect(() => ludoEventBindings.inbound[LudoEvents.move]!.parse({ token: 4 })).toThrow();

    const registry = new GameRegistry();
    registry.register(ludoGame);
    expect(registry.get('ludo').maxPlayers).toBe(4);
  });
});
