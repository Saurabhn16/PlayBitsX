import { describe, expect, it } from 'vitest';
import { bingoEngine } from '../bingo.engine';
import { uncalledNumbers } from '../bingo.rules';
import { MAX_CONSECUTIVE_TIMEOUTS, MAX_SHUFFLES, type BingoState } from '../bingo.types';
import { act, newGame, player, seeded, startedGame, system } from './helpers';

/** Each player calls a random uncalled number on their turn until the game ends. */
function playToEnd(state: BingoState, random: () => number, now: number) {
  const events = [];
  let turns = 0;
  while (state.phase === 'PLAYING') {
    const current = state.players[state.turnIndex]!.id;
    const options = uncalledNumbers(state);
    const number = options[Math.floor(random() * options.length)]!;
    const t = act(state, { type: 'CALL_NUMBER', number }, player(current), { now: now + turns * 1000, random });
    state = t.state;
    events.push(...t.events);
    turns++;
    if (turns > 25) throw new Error('game did not terminate');
  }
  return { state, events, turns };
}

describe('Bingo engine', () => {
  it('initializes 2–5 players in SETUP with valid private boards', () => {
    for (let n = 2; n <= 5; n++) {
      const { state, ids } = newGame(n);
      expect(state.phase).toBe('SETUP');
      expect(state.players.map((p) => p.id)).toEqual(ids);
      for (const id of ids) {
        const priv = bingoEngine.getPrivateState(state, id)!;
        expect(new Set(priv.board).size).toBe(25);
        expect(priv.shufflesRemaining).toBe(MAX_SHUFFLES);
      }
    }
  });

  it('refuses fewer than 2 players', () => {
    expect(() => newGame(1)).toThrow();
  });

  it('keeps boards out of the public state until the game finishes', () => {
    const { state } = newGame(3);
    const pub = bingoEngine.getPublicState(state);
    expect(pub.revealedBoards).toBeNull();
    expect(JSON.stringify(pub)).not.toContain('"board"');
    expect(bingoEngine.getPrivateState(state, 'stranger')).toBeNull();
  });

  it('allows shuffling only in setup and up to the limit', () => {
    let { state, clock, random } = newGame(2);
    const ctx = clock.ctx(random);
    const before = state.players[1]!.board;
    state = act(state, { type: 'SHUFFLE_BOARD' }, player('p2'), ctx).state;
    expect(state.players[1]!.board).not.toEqual(before);
    for (let i = 1; i < MAX_SHUFFLES; i++) state = act(state, { type: 'SHUFFLE_BOARD' }, player('p2'), ctx).state;
    expect(() => act(state, { type: 'SHUFFLE_BOARD' }, player('p2'), ctx)).toThrow('SHUFFLE_LIMIT_REACHED');

    state = act(state, { type: 'START_GAME' }, player('p1'), ctx).state;
    expect(() => act(state, { type: 'SHUFFLE_BOARD' }, player('p1'), ctx)).toThrow('WRONG_PHASE');
  });

  it('only lets the host start the game', () => {
    const { state, clock, random } = newGame(3);
    expect(() => act(state, { type: 'START_GAME' }, player('p2'), clock.ctx(random))).toThrow('NOT_HOST');
    const started = act(state, { type: 'START_GAME' }, player('p1'), clock.ctx(random)).state;
    expect(started.phase).toBe('PLAYING');
    expect(bingoEngine.getPublicState(started).currentPlayerId).toBe('p1');
  });

  it('enforces turn order, valid numbers and no repeats', () => {
    const { state, clock, random } = startedGame(3);
    const ctx = clock.ctx(random);
    expect(() => act(state, { type: 'CALL_NUMBER', number: 5 }, player('p2'), ctx)).toThrow('NOT_YOUR_TURN');
    expect(() => act(state, { type: 'CALL_NUMBER', number: 26 }, player('p1'), ctx)).toThrow('INVALID_NUMBER');
    const s1 = act(state, { type: 'CALL_NUMBER', number: 5 }, player('p1'), ctx).state;
    expect(bingoEngine.getPublicState(s1).currentPlayerId).toBe('p2');
    expect(() => act(s1, { type: 'CALL_NUMBER', number: 5 }, player('p2'), ctx)).toThrow('NUMBER_ALREADY_CALLED');
    const s2 = act(s1, { type: 'CALL_NUMBER', number: 6 }, player('p2'), ctx).state;
    const s3 = act(s2, { type: 'CALL_NUMBER', number: 7 }, player('p3'), ctx).state;
    expect(bingoEngine.getPublicState(s3).currentPlayerId).toBe('p1');
  });

  it('rejects player-sent system actions and early deadlines', () => {
    const { state, clock, random } = startedGame(2);
    expect(() => act(state, { type: 'TURN_TIMEOUT' }, player('p1'), clock.ctx(random))).toThrow('FORBIDDEN_ACTION');
    expect(() => act(state, { type: 'TURN_TIMEOUT' }, system, clock.ctx(random))).toThrow('DEADLINE_NOT_REACHED');
    expect(() => act(state, { type: 'CALL_NUMBER', number: 1 }, system, clock.ctx(random))).toThrow('FORBIDDEN_ACTION');
  });

  it.each([2, 3, 4, 5])('always produces a winner with %i players', (n) => {
    for (let seed = 1; seed <= 25; seed++) {
      const { state, random, clock } = startedGame(n, { seed });
      const end = playToEnd(state, random, clock.now);
      expect(end.state.phase).toBe('FINISHED');
      expect(end.state.finishReason).toBe('LINES_COMPLETED');
      expect(end.state.winnerIds.length).toBeGreaterThan(0);
      for (const id of end.state.winnerIds) {
        expect(end.state.players.find((p) => p.id === id)!.completedLines.length).toBeGreaterThanOrEqual(5);
      }
      const results = bingoEngine.calculateResults(end.state);
      expect(results.standings).toHaveLength(n);
      expect(results.standings.filter((s) => s.outcome === 'WIN').map((s) => s.playerId).sort()).toEqual(
        [...end.state.winnerIds].sort(),
      );
      expect(results.standings[0]!.placement).toBe(1);
      expect(bingoEngine.getPublicState(end.state).revealedBoards).not.toBeNull();
      expect(bingoEngine.getNextDeadline!(end.state)).toBeNull();
    }
  });

  it('declares every player who reaches the target on the same call a winner', () => {
    const { state: initial, clock, random } = newGame(2, { config: { winningLines: 1 } });
    // Identical boards: every call completes the same lines for both players.
    const board = Array.from({ length: 25 }, (_, i) => i + 1);
    let state: BingoState = { ...initial, players: initial.players.map((p) => ({ ...p, board })) };
    state = act(state, { type: 'START_GAME' }, player('p1'), clock.ctx(random)).state;
    for (const [i, n] of [1, 2, 3, 4, 5].entries()) {
      state = act(state, { type: 'CALL_NUMBER', number: n }, player(i % 2 === 0 ? 'p1' : 'p2'), clock.ctx(random)).state;
    }
    expect(state.phase).toBe('FINISHED');
    expect(state.winnerIds).toEqual(['p1', 'p2']);
    const results = bingoEngine.calculateResults(state);
    expect(results.standings.every((s) => s.placement === 1 && s.outcome === 'WIN')).toBe(true);
    expect(results.summary.sharedVictory).toBe(true);
  });

  it('auto-calls on turn timeout and forfeits idle players', () => {
    let { state, clock, random } = startedGame(3, { config: { turnTimeLimitSeconds: 10 } });
    const deadlineCtx = () => ({ now: state.phaseDeadlineAt!, random });
    const t = act(state, { type: 'TURN_TIMEOUT' }, system, deadlineCtx());
    expect(t.events[0]).toMatchObject({ type: 'NUMBER_CALLED', calledBy: 'p1', auto: true });
    state = t.state;
    expect(state.players[0]!.consecutiveTimeouts).toBe(1);

    // p2 and p3 play normally, p1 keeps timing out until removed.
    for (let round = 1; round < MAX_CONSECUTIVE_TIMEOUTS; round++) {
      for (const id of ['p2', 'p3']) {
        const number = uncalledNumbers(state)[0]!;
        state = act(state, { type: 'CALL_NUMBER', number }, player(id), clock.ctx(random)).state;
      }
      if (state.phase !== 'PLAYING') return; // someone won early
      state = act(state, { type: 'TURN_TIMEOUT' }, system, deadlineCtx()).state;
    }
    if (state.phase !== 'PLAYING') return;
    expect(state.players[0]!.status).toBe('FORFEITED');
    expect(bingoEngine.getPublicState(state).currentPlayerId).toBe('p2');
  });

  it('auto-starts when the setup deadline passes', () => {
    const { state, random } = newGame(2);
    const t = act(state, { type: 'SETUP_TIMEOUT' }, system, { now: state.phaseDeadlineAt!, random });
    expect(t.state.phase).toBe('PLAYING');
    expect(t.events[0]).toMatchObject({ type: 'GAME_STARTED', auto: true });
    expect(bingoEngine.getNextDeadline!(t.state)).toMatchObject({ action: { type: 'TURN_TIMEOUT' } });
  });

  it('skips a player who leaves on their turn and ends with the last player standing', () => {
    const { state, clock, random } = startedGame(3);
    const ctx = clock.ctx(random);
    const afterLeave = bingoEngine.removePlayer(state, 'p1', ctx);
    expect(afterLeave.events[0]).toMatchObject({ type: 'PLAYER_FORFEITED', playerId: 'p1' });
    expect(bingoEngine.getPublicState(afterLeave.state).currentPlayerId).toBe('p2');
    expect(afterLeave.state.hostId).toBe('p2');

    const end = bingoEngine.removePlayer(afterLeave.state, 'p3', ctx);
    expect(end.state.phase).toBe('FINISHED');
    expect(end.state.finishReason).toBe('LAST_PLAYER_STANDING');
    expect(end.state.winnerIds).toEqual(['p2']);
    const standings = bingoEngine.calculateResults(end.state).standings;
    expect(standings.find((s) => s.playerId === 'p2')).toMatchObject({ placement: 1, outcome: 'WIN' });
    expect(standings.filter((s) => s.outcome === 'FORFEIT')).toHaveLength(2);

    // Leaving a finished game is a no-op.
    expect(bingoEngine.removePlayer(end.state, 'p2', ctx)).toEqual({ state: end.state, events: [] });
  });

  it('restores a snapshot and rejects corrupt or unknown-version state', () => {
    const { state } = startedGame(4);
    const roundTrip = bingoEngine.restoreState(JSON.parse(JSON.stringify(state)));
    expect(roundTrip).toEqual(state);
    expect(() => bingoEngine.restoreState({ ...state, schemaVersion: 99 })).toThrow(/schema version/);
    const corrupt = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, board: [1, 1, 1] } : p)) };
    expect(() => bingoEngine.restoreState(corrupt)).toThrow();
    expect(() => bingoEngine.restoreState({ ...state, turnIndex: 9 })).toThrow();
  });

  it('is deterministic for the same seed', () => {
    const a = playToEnd(startedGame(4, { seed: 9 }).state, seeded(1), 0);
    const b = playToEnd(startedGame(4, { seed: 9 }).state, seeded(1), 0);
    expect(a.state).toEqual(b.state);
  });
});

describe('starting player', () => {
  it('rotates through the seats with each rematch in the room', () => {
    const firstCaller = (matchNumber: number) =>
      bingoEngine.getPublicState(startedGame(3, { matchNumber }).state).currentPlayerId;
    expect([1, 2, 3, 4].map(firstCaller)).toEqual(['p1', 'p2', 'p3', 'p1']);
  });
});

describe('public scoreboard data', () => {
  it('counts completed lines by kind, announces the first caller in setup and times the match', () => {
    const { state: initial, clock, random } = newGame(2, { config: { winningLines: 3 }, matchNumber: 2 });
    const setup = bingoEngine.getPublicState(initial);
    expect(setup.startingPlayerId).toBe('p2');
    expect(setup.startedPlayingAt).toBeNull();

    // p1: row 0 is 1..5, so calling 1..5 completes it and 1,6,11,16,21 completes column 0.
    const board = Array.from({ length: 25 }, (_, i) => i + 1);
    let state: BingoState = { ...initial, players: initial.players.map((p) => (p.id === 'p1' ? { ...p, board } : p)) };
    state = act(state, { type: 'START_GAME' }, player('p1'), clock.ctx(random)).state;
    expect(bingoEngine.getPublicState(state).startingPlayerId).toBeNull();
    const callers = ['p2', 'p1'];
    for (const [i, n] of [1, 2, 3, 4, 5, 6, 11, 16, 21].entries()) {
      state = act(state, { type: 'CALL_NUMBER', number: n }, player(callers[i % 2]!), clock.ctx(random)).state;
    }
    const p1 = bingoEngine.getPublicState(state).players.find((p) => p.id === 'p1')!;
    expect(p1.completedLines).toBe(2);
    expect(p1.lines).toEqual({ rows: 1, columns: 1, diagonals: 0 });
    expect(bingoEngine.getPublicState(state).startedPlayingAt).toEqual(expect.any(Number));
  });
});
