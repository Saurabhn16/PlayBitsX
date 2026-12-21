import { CHESS_DEFAULT_CONFIG, CHESS_FIRST_MOVE_MS, ChessEvents, type ChessConfig } from '@bitlobby/contracts/games/chess';
import { GameRegistry, type GameActor, type GameContext } from '@bitlobby/game-sdk';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { chessEngine } from '../chess.engine';
import { chessEventBindings } from '../chess.events';
import { chessGame } from '../chess.module';
import { canMate, hostPlaysWhite } from '../chess.rules';
import { FIRST_MOVE_GRACE_MS, type ChessAction, type ChessState } from '../chess.types';

const T0 = 1_700_000_000_000;
const ctx = (now = T0): GameContext => ({ now, random: () => 0.5 });
const system: GameActor = { kind: 'system' };
const as = (playerId: string): GameActor => ({ kind: 'player', playerId });

function newGame(config: Partial<ChessConfig> = {}, matchNumber = 1) {
  return chessEngine.initialize(
    {
      sessionId: 's1',
      hostId: 'host',
      players: [
        { id: 'host', seat: 0, displayName: 'Ana' },
        { id: 'guest', seat: 1, displayName: 'Ben' },
      ],
      config: { ...CHESS_DEFAULT_CONFIG, colour: 'white', ...config },
      matchNumber,
    },
    ctx(),
  );
}

function act(state: ChessState, action: ChessAction, actor: GameActor, now = T0) {
  const validation = chessEngine.validateAction(state, action, actor, ctx(now));
  if (!validation.ok) throw new Error(validation.code);
  return chessEngine.processAction(state, action, actor, ctx(now));
}

const toMove = (state: ChessState) => state.players.find((p) => p.colour === (state.moves.length % 2 === 0 ? 'w' : 'b'))!.id;

/** Plays SAN moves for whoever is to move, `step` ms apart. */
function play(state: ChessState, sans: string[], start = T0, step = 1000) {
  const board = new Chess();
  for (const m of state.moves) board.move({ from: m.from, to: m.to, promotion: m.promotion ?? undefined });
  let now = start;
  for (const san of sans) {
    const { from, to, promotion } = board.move(san);
    now += step;
    state = act(state, { type: 'MOVE', from, to, promotion: promotion as 'q' | undefined }, as(toMove(state)), now).state;
  }
  return state;
}

describe('colours', () => {
  it('gives the host the chosen colour first and swaps on every rematch; random is fixed per pair', () => {
    expect(newGame({ colour: 'white' }).players.map((p) => p.colour)).toEqual(['w', 'b']);
    expect(newGame({ colour: 'white' }, 2).players.map((p) => p.colour)).toEqual(['b', 'w']);
    expect(newGame({ colour: 'black' }).players.map((p) => p.colour)).toEqual(['b', 'w']);
    const ids = ['a', 'b'];
    expect(hostPlaysWhite({ ...CHESS_DEFAULT_CONFIG, colour: 'random' }, ids, 1)).toBe(!hostPlaysWhite({ ...CHESS_DEFAULT_CONFIG, colour: 'random' }, ids, 2));
  });
});

describe('game endings', () => {
  it('checkmate wins, with standings and a PGN', () => {
    const done = play(newGame(), ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
    expect(done).toMatchObject({ phase: 'FINISHED', finishReason: 'CHECKMATE', winnerIds: ['host'] });
    const results = chessEngine.calculateResults(done);
    expect(results.standings.map((s) => [s.playerId, s.outcome])).toEqual([
      ['host', 'WIN'],
      ['guest', 'LOSS'],
    ]);
    expect(results.summary.pgn).toContain('[White "Ana"]');
    expect(results.summary.pgn).toContain('4. Qxf7# 1-0');
  });

  it('stalemate and threefold repetition are draws', () => {
    const stalemate = play(newGame(), ['e3', 'a5', 'Qh5', 'Ra6', 'Qxa5', 'h5', 'h4', 'Rah6', 'Qxc7', 'f6', 'Qxd7+', 'Kf7', 'Qxb7', 'Qd3', 'Qxb8', 'Qh7', 'Qxc8', 'Kg6', 'Qe6']);
    expect(stalemate).toMatchObject({ finishReason: 'STALEMATE', winnerIds: [] });
    expect(chessEngine.calculateResults(stalemate).standings.every((s) => s.outcome === 'DRAW' && s.placement === 1)).toBe(true);

    const repeated = play(newGame(), ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);
    expect(repeated.finishReason).toBe('THREEFOLD');
  });

  it('rejects illegal and out-of-turn moves', () => {
    const state = newGame();
    expect(() => act(state, { type: 'MOVE', from: 'e2', to: 'e5' }, as('host'))).toThrow('ILLEGAL_MOVE');
    expect(() => act(state, { type: 'MOVE', from: 'e7', to: 'e5' }, as('guest'))).toThrow('NOT_YOUR_TURN');
  });
});

describe('clocks', () => {
  it('starts the clocks after both first moves and adds the increment', () => {
    let state = newGame({ timeControl: '3+2' });
    state = play(state, ['e4', 'e5'], T0, 10_000);
    expect(state.clocks).toEqual({ w: 180_000, b: 180_000 });
    state = play(state, ['Nf3'], T0 + 20_000, 7_000);
    expect(state.clocks).toEqual({ w: 180_000 - 7_000 + 2_000, b: 180_000 });
    expect(chessEngine.getNextDeadline!(state)).toEqual({ at: T0 + 27_000 + 180_000, action: { type: 'FLAG' } });
  });

  it('aborts with no result when a first move is not made in time', () => {
    const state = newGame();
    const deadline = chessEngine.getNextDeadline!(state)!;
    expect(deadline).toEqual({ at: T0 + FIRST_MOVE_GRACE_MS + CHESS_FIRST_MOVE_MS, action: { type: 'ABORT' } });
    expect(() => act(state, { type: 'ABORT' }, system, deadline.at - 1)).toThrow('DEADLINE_NOT_REACHED');
    const aborted = act(state, { type: 'ABORT' }, system, deadline.at).state;
    expect(aborted.finishReason).toBe('ABORTED');
    expect(chessEngine.calculateResults(aborted).standings).toEqual([]);
  });

  it('loses on time, unless the opponent cannot mate', () => {
    const state = play(newGame({ timeControl: '1+0' }), ['e4', 'e5']);
    const flagAt = chessEngine.getNextDeadline!(state)!.at;
    expect(() => act(state, { type: 'MOVE', from: 'g1', to: 'f3' }, as('host'), flagAt + 1)).toThrow('OUT_OF_TIME');
    const flagged = act(state, { type: 'FLAG' }, system, flagAt).state;
    expect(flagged).toMatchObject({ finishReason: 'TIMEOUT', winnerIds: ['guest'] });

    // A lone king, or king and one minor piece, can never mate: flagging against it is a draw.
    expect(canMate(new Chess('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), 'b')).toBe(false);
    expect(canMate(new Chess('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), 'w')).toBe(true);
    expect(canMate(new Chess('4k3/8/8/8/8/5n2/4P3/4K3 w - - 0 1'), 'b')).toBe(false);
  });
});

describe('offers and takebacks', () => {
  it('a draw can be offered, is limited, closes when the opponent moves, and can be accepted', () => {
    let state = newGame();
    state = act(state, { type: 'OFFER_DRAW' }, as('host')).state;
    expect(state.drawOfferBy).toBe('host');
    expect(() => act(state, { type: 'RESPOND_DRAW', accept: true }, as('host'))).toThrow('NO_OFFER');
    state = play(state, ['e4', 'e5']);
    expect(state.drawOfferBy).toBeNull();
    expect(() => act(state, { type: 'OFFER_DRAW' }, as('host'))).toThrow('OFFER_TOO_SOON');
    state = act(state, { type: 'OFFER_DRAW' }, as('guest')).state;
    const agreed = act(state, { type: 'RESPOND_DRAW', accept: true }, as('host')).state;
    expect(agreed).toMatchObject({ finishReason: 'AGREEMENT', winnerIds: [] });
  });

  it('takebacks need consent and are for casual games only', () => {
    expect(() => act(play(newGame(), ['e4']), { type: 'REQUEST_TAKEBACK' }, as('host'))).toThrow('TAKEBACK_NOT_ALLOWED');
    let state = play(newGame({ timeControl: 'none' }), ['e4', 'e5']);
    state = act(state, { type: 'REQUEST_TAKEBACK' }, as('host')).state;
    const undone = act(state, { type: 'RESPOND_TAKEBACK', accept: true }, as('guest')).state;
    expect(undone.moves.map((m) => m.san)).toEqual([]);
    state = act(state, { type: 'RESPOND_TAKEBACK', accept: false }, as('guest')).state;
    expect(state.takebackBy).toBeNull();
    state = act(state, { type: 'REQUEST_TAKEBACK' }, as('guest')).state;
    expect(act(state, { type: 'RESPOND_TAKEBACK', accept: true }, as('host')).state.moves.map((m) => m.san)).toEqual(['e4']);
  });

  it('resigning or leaving hands the win to the opponent', () => {
    expect(act(newGame(), { type: 'RESIGN' }, as('guest')).state).toMatchObject({ finishReason: 'RESIGNATION', winnerIds: ['host'] });
    const left = chessEngine.removePlayer(newGame(), 'host', ctx()).state;
    expect(left).toMatchObject({ finishReason: 'LEFT', winnerIds: ['guest'] });
    expect(chessEngine.calculateResults(left).standings.find((s) => s.playerId === 'host')!.outcome).toBe('FORFEIT');
  });
});

describe('module', () => {
  it('restores a snapshot, maps events and registers with the SDK', () => {
    const state = play(newGame(), ['d4', 'd5', 'c4']);
    expect(chessEngine.restoreState!(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(() => chessEngine.restoreState!({ ...state, moves: [{ from: 'e2', to: 'e5', promotion: null, san: 'e5', at: T0 }] })).toThrow();
    expect(chessEngine.getPublicState(state).fen).toBe('rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq - 0 2');
    const moved = act(state, { type: 'MOVE', from: 'e7', to: 'e6' }, as('guest'));
    expect(chessEventBindings.outbound(moved.events[0]!, moved.state)[0]!.event).toBe(ChessEvents.moveMade);
    expect(chessEventBindings.inbound[ChessEvents.move]!.parse({ from: 'e7', to: 'e8', promotion: 'q' })).toEqual({ type: 'MOVE', from: 'e7', to: 'e8', promotion: 'q' });
    const registry = new GameRegistry();
    registry.register(chessGame);
    expect(registry.get('chess').maxPlayers).toBe(2);
  });
});
