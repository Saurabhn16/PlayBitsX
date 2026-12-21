import {
  CHESS_DRAW_OFFER_INTERVAL,
  CHESS_TIME_CONTROLS,
  type ChessColour,
  type ChessConfig,
  type ChessFinishReason,
  type ChessPrivateState,
  type ChessPublicState,
} from '@bitlobby/contracts/games/chess';
import type { GameEngine, GameResults, GameTransition } from '@bitlobby/game-sdk';
import {
  canMate,
  clockRunning,
  deadlineOf,
  hostPlaysWhite,
  opponentOf,
  pgnResult,
  playerOf,
  rankStandings,
  replay,
  toPgn,
  turnOf,
} from './chess.rules';
import {
  CHESS_STATE_SCHEMA_VERSION,
  FIRST_MOVE_GRACE_MS,
  type ChessAction,
  type ChessDomainEvent,
  type ChessPlayerState,
  type ChessState,
} from './chess.types';
import { ChessStateSnapshotSchema, validateChessAction } from './chess.validation';

type Transition = GameTransition<ChessState, ChessDomainEvent>;

function finish(state: ChessState, winnerIds: string[], reason: ChessFinishReason, now: number): Transition {
  return {
    state: { ...state, phase: 'FINISHED', winnerIds, finishReason: reason, finishedAt: now, drawOfferBy: null, takebackBy: null },
    events: [{ type: 'GAME_FINISHED', winnerIds, reason }],
  };
}

function move(state: ChessState, action: Extract<ChessAction, { type: 'MOVE' }>, now: number): Transition {
  const board = replay(state);
  const mover = turnOf(state);
  const moverId = playerOf(state, mover).id;
  const played = board.move({ from: action.from, to: action.to, promotion: action.promotion });

  let clocks = state.clocks;
  if (clocks && clockRunning(state)) {
    const { incrementMs } = CHESS_TIME_CONTROLS[state.config.timeControl]!;
    clocks = { ...clocks, [mover]: Math.max(0, clocks[mover] - (now - state.turnStartedAt)) + incrementMs };
  }
  const record = { san: played.san, from: played.from, to: played.to, promotion: played.promotion ?? null };
  const next: ChessState = {
    ...state,
    moves: [...state.moves, { ...record, at: now }],
    clocks,
    turnStartedAt: now,
    // Moving answers the opponent's draw offer with "no"; any move closes a takeback request.
    drawOfferBy: state.drawOfferBy === moverId ? moverId : null,
    takebackBy: null,
  };
  const events: ChessDomainEvent[] = [{ type: 'MOVE_MADE', ply: next.moves.length, move: record, playerId: moverId }];

  const ending: ChessFinishReason | null = board.isCheckmate()
    ? 'CHECKMATE'
    : board.isStalemate()
      ? 'STALEMATE'
      : board.isInsufficientMaterial()
        ? 'INSUFFICIENT_MATERIAL'
        : board.isThreefoldRepetition()
          ? 'THREEFOLD'
          : board.isDrawByFiftyMoves()
            ? 'FIFTY_MOVES'
            : null;
  if (!ending) return { state: next, events };
  const done = finish(next, ending === 'CHECKMATE' ? [moverId] : [], ending, now);
  return { state: done.state, events: [...events, ...done.events] };
}

/** Undoes the requester's last move (and the reply to it, if there was one). */
function takeBack(state: ChessState, requesterId: string, now: number): ChessState {
  const requester = state.players.find((p) => p.id === requesterId)!;
  const lastBy: ChessColour = (state.moves.length - 1) % 2 === 0 ? 'w' : 'b';
  const undo = lastBy === requester.colour ? 1 : 2;
  return { ...state, moves: state.moves.slice(0, state.moves.length - undo), turnStartedAt: now, takebackBy: null, drawOfferBy: null };
}

export const chessEngine: GameEngine<ChessConfig, ChessState, ChessAction, ChessDomainEvent, ChessPublicState, ChessPrivateState, ChessPlayerState> = {
  initialize({ players, config, matchNumber, hostId }, ctx) {
    if (players.length !== 2) throw new Error('Chess needs exactly 2 players');
    const ordered = [...players].sort((a, b) => a.seat - b.seat);
    const host = ordered.find((p) => p.id === hostId) ?? ordered[0]!;
    const hostWhite = hostPlaysWhite(config, ordered.map((p) => p.id), matchNumber);
    const control = CHESS_TIME_CONTROLS[config.timeControl];
    return {
      schemaVersion: CHESS_STATE_SCHEMA_VERSION,
      phase: 'PLAYING',
      config,
      players: ordered.map((p) => ({
        id: p.id,
        seat: p.seat,
        colour: (p.id === host.id) === hostWhite ? 'w' : 'b',
        displayName: p.displayName,
        status: 'ACTIVE',
        nextDrawOfferAt: 0,
      })),
      moves: [],
      clocks: control ? { w: control.initialMs, b: control.initialMs } : null,
      // White gets a little longer for the first move while both pages load.
      turnStartedAt: ctx.now + FIRST_MOVE_GRACE_MS,
      drawOfferBy: null,
      takebackBy: null,
      startedAt: ctx.now,
      finishedAt: null,
      winnerIds: [],
      finishReason: null,
    };
  },

  createPlayerState() {
    return {};
  },

  validateAction: validateChessAction,

  processAction(state, action, actor, ctx) {
    const actorId = actor.kind === 'player' ? actor.playerId : '';
    switch (action.type) {
      case 'MOVE':
        return move(state, action, ctx.now);
      case 'RESIGN':
        return finish(state, [opponentOf(state, actorId).id], 'RESIGNATION', ctx.now);
      case 'OFFER_DRAW':
        return {
          state: {
            ...state,
            drawOfferBy: actorId,
            players: state.players.map((p) => (p.id === actorId ? { ...p, nextDrawOfferAt: state.moves.length + CHESS_DRAW_OFFER_INTERVAL } : p)),
          },
          events: [{ type: 'OFFER_CHANGED' }],
        };
      case 'RESPOND_DRAW':
        return action.accept
          ? finish(state, [], 'AGREEMENT', ctx.now)
          : { state: { ...state, drawOfferBy: null }, events: [{ type: 'OFFER_CHANGED' }] };
      case 'REQUEST_TAKEBACK':
        return { state: { ...state, takebackBy: actorId }, events: [{ type: 'OFFER_CHANGED' }] };
      case 'RESPOND_TAKEBACK':
        return {
          state: action.accept ? takeBack(state, state.takebackBy!, ctx.now) : { ...state, takebackBy: null },
          events: [{ type: 'OFFER_CHANGED' }],
        };
      case 'FLAG': {
        // Out of time loses, unless the opponent could never mate: then it is a draw.
        const loser = turnOf(state);
        const winner = playerOf(state, loser === 'w' ? 'b' : 'w');
        const clocks = state.clocks ? { ...state.clocks, [loser]: 0 } : null;
        const flagged = { ...state, clocks };
        return canMate(replay(state), winner.colour)
          ? finish(flagged, [winner.id], 'TIMEOUT', ctx.now)
          : finish(flagged, [], 'TIMEOUT_DRAW', ctx.now);
      }
      case 'ABORT':
        return finish(state, [], 'ABORTED', ctx.now);
    }
  },

  removePlayer(state, playerId, ctx) {
    const player = state.players.find((p) => p.id === playerId);
    if (state.phase === 'FINISHED' || !player || player.status !== 'ACTIVE') return { state, events: [] };
    const left = { ...state, players: state.players.map((p) => (p.id === playerId ? { ...p, status: 'FORFEITED' as const } : p)) };
    const done = finish(left, [opponentOf(state, playerId).id], 'LEFT', ctx.now);
    return { state: done.state, events: [{ type: 'PLAYER_FORFEITED', playerId }, ...done.events] };
  },

  getPublicState(state) {
    const board = replay(state);
    const turn = turnOf(state);
    return {
      phase: state.phase,
      config: state.config,
      players: state.players.map(({ id, seat, colour, status, nextDrawOfferAt }) => ({ id, seat, colour, status, nextDrawOfferAt })),
      fen: board.fen(),
      moves: state.moves.map(({ san, from, to, promotion }) => ({ san, from, to, promotion })),
      turn,
      currentPlayerId: state.phase === 'PLAYING' ? playerOf(state, turn).id : null,
      check: board.inCheck(),
      clocks: state.clocks,
      clockRunning: clockRunning(state),
      turnStartedAt: state.turnStartedAt,
      deadlineAt: deadlineOf(state),
      drawOfferBy: state.drawOfferBy,
      takebackBy: state.takebackBy,
      startedAt: state.startedAt,
      finishedAt: state.finishedAt,
      winnerIds: state.winnerIds,
      finishReason: state.finishReason,
    };
  },

  getPrivateState(state, playerId) {
    const player = state.players.find((p) => p.id === playerId);
    return player ? { playerId, colour: player.colour } : null;
  },

  isComplete(state) {
    return state.phase === 'FINISHED';
  },

  calculateResults(state): GameResults {
    if (state.phase !== 'FINISHED' || !state.finishReason) throw new Error('Chess game is not finished');
    return {
      endReason: state.finishReason,
      standings: rankStandings(state),
      summary: {
        winnerIds: state.winnerIds,
        fen: replay(state).fen(),
        moves: state.moves.map((m) => m.san),
        pgn: toPgn(state),
        colours: Object.fromEntries(state.players.map((p) => [p.id, p.colour])),
        result: pgnResult(state),
        timeControl: state.config.timeControl,
      },
    };
  },

  restoreState(snapshot) {
    const raw = snapshot as { schemaVersion?: unknown } | null;
    if (raw?.schemaVersion !== CHESS_STATE_SCHEMA_VERSION) {
      throw new Error(`Unsupported chess state schema version: ${String(raw?.schemaVersion)}`);
    }
    const state = ChessStateSnapshotSchema.parse(snapshot) as ChessState;
    replay(state); // throws if a stored move is illegal
    return { ...state, players: [...state.players].sort((a, b) => a.seat - b.seat) };
  },

  getNextDeadline(state) {
    const at = deadlineOf(state);
    if (at === null) return null;
    return { at, action: { type: clockRunning(state) ? 'FLAG' : 'ABORT' } };
  },
};
