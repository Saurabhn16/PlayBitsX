import {
  autoGridSize,
  lineCount,
  type SquaresConfig,
  type SquaresPrivateState,
  type SquaresPublicState,
} from '@bitlobby/contracts/games/squares';
import type { GameEngine, GameResults, GameTransition } from '@bitlobby/game-sdk';
import {
  activePlayers,
  boxesCompletedBy,
  boxesOf,
  boxOwners,
  currentPlayer,
  drawnLines,
  findWinners,
  lineOwners,
  nextActiveIndex,
  openLines,
  rankStandings,
  safeLines,
} from './squares.rules';
import {
  FIRST_TURN_GRACE_MS,
  MAX_CONSECUTIVE_TIMEOUTS,
  SQUARES_STATE_SCHEMA_VERSION,
  type SquaresAction,
  type SquaresDomainEvent,
  type SquaresPlayer,
  type SquaresPlayerState,
  type SquaresState,
} from './squares.types';
import { SquaresStateSnapshotSchema, validateSquaresAction } from './squares.validation';

type Transition = GameTransition<SquaresState, SquaresDomainEvent>;

const turnDeadline = (state: SquaresState, now: number) => now + state.config.turnTimeLimitSeconds * 1000;

function withPlayer(state: SquaresState, playerId: string, update: (p: SquaresPlayer) => SquaresPlayer): SquaresState {
  return { ...state, players: state.players.map((p) => (p.id === playerId ? update(p) : p)) };
}

function finish(state: SquaresState, winnerIds: string[], reason: NonNullable<SquaresState['finishReason']>, now: number): Transition {
  return {
    state: { ...state, phase: 'FINISHED', winnerIds, finishReason: reason, finishedAt: now, turnDeadlineAt: null, chain: 0 },
    events: [{ type: 'GAME_FINISHED', winnerIds, reason }],
  };
}

/**
 * Draws a line for the current player. Completing a box scores it and the
 * player goes again; otherwise the turn passes. The game ends when every line
 * is drawn.
 */
function drawLine(state: SquaresState, line: number, auto: boolean, now: number): Transition {
  const player = currentPlayer(state)!;
  const boxes = boxesCompletedBy(state.gridSize, drawnLines(state), line);
  const moves = [...state.moves, { line, playerId: player.id, boxes, auto, at: now }];
  let next: SquaresState = withPlayer({ ...state, moves }, player.id, (p) => ({
    ...p,
    consecutiveTimeouts: auto ? p.consecutiveTimeouts + 1 : 0,
  }));
  const drawn = (nextPlayerId: string | null, turnDeadlineAt: number | null): SquaresDomainEvent => ({
    type: 'LINE_DRAWN',
    sequence: moves.length,
    line,
    playerId: player.id,
    boxes,
    auto,
    nextPlayerId,
    turnDeadlineAt,
  });

  if (moves.length === lineCount(state.gridSize)) {
    const finished = finish(next, findWinners(next), 'BOARD_COMPLETE', now);
    return { state: finished.state, events: [drawn(null, null), ...finished.events] };
  }

  const events: SquaresDomainEvent[] = [];
  // A player who keeps timing out is removed so idle players cannot stall the game.
  if (auto && next.players[state.turnIndex]!.consecutiveTimeouts >= MAX_CONSECUTIVE_TIMEOUTS) {
    next = withPlayer(next, player.id, (p) => ({ ...p, status: 'FORFEITED' }));
    events.push({ type: 'PLAYER_FORFEITED', playerId: player.id, reason: 'IDLE' });
    const remaining = activePlayers(next);
    if (remaining.length <= 1) {
      const finished = finish(next, remaining.map((p) => p.id), 'LAST_PLAYER_STANDING', now);
      return { state: finished.state, events: [drawn(null, null), ...events, ...finished.events] };
    }
  }

  const keepsTurn = boxes.length > 0 && next.players[state.turnIndex]!.status === 'ACTIVE';
  const turnIndex = keepsTurn ? state.turnIndex : nextActiveIndex(next.players, state.turnIndex);
  const deadline = turnDeadline(next, now);
  next = { ...next, turnIndex, chain: keepsTurn ? state.chain + boxes.length : 0, turnDeadlineAt: deadline };
  return { state: next, events: [drawn(next.players[turnIndex]!.id, deadline), ...events] };
}

export const squaresEngine: GameEngine<
  SquaresConfig,
  SquaresState,
  SquaresAction,
  SquaresDomainEvent,
  SquaresPublicState,
  SquaresPrivateState,
  SquaresPlayerState
> = {
  initialize({ players, config, matchNumber }, ctx) {
    if (players.length < 2) throw new Error('Connect Square needs at least 2 players');
    const ordered = [...players].sort((a, b) => a.seat - b.seat);
    return {
      schemaVersion: SQUARES_STATE_SCHEMA_VERSION,
      phase: 'PLAYING',
      config,
      gridSize: config.gridSize ?? autoGridSize(ordered.length),
      players: ordered.map((p) => ({ id: p.id, seat: p.seat, status: 'ACTIVE', consecutiveTimeouts: 0 })),
      // Who moves first rotates with every rematch in the room.
      turnIndex: (Math.max(1, matchNumber) - 1) % ordered.length,
      moves: [],
      chain: 0,
      turnDeadlineAt: ctx.now + config.turnTimeLimitSeconds * 1000 + FIRST_TURN_GRACE_MS,
      startedAt: ctx.now,
      finishedAt: null,
      winnerIds: [],
      finishReason: null,
    };
  },

  createPlayerState() {
    return {};
  },

  validateAction: validateSquaresAction,

  processAction(state, action, _actor, ctx) {
    switch (action.type) {
      case 'DRAW_LINE':
        return drawLine(state, action.line, false, ctx.now);
      case 'TURN_TIMEOUT': {
        const safe = safeLines(state);
        const options = safe.length > 0 ? safe : openLines(state);
        return drawLine(state, options[Math.floor(ctx.random() * options.length)]!, true, ctx.now);
      }
    }
  },

  removePlayer(state, playerId, ctx) {
    const player = state.players.find((p) => p.id === playerId);
    if (state.phase === 'FINISHED' || !player || player.status !== 'ACTIVE') return { state, events: [] };

    let next = withPlayer(state, playerId, (p) => ({ ...p, status: 'FORFEITED' }));
    const events: SquaresDomainEvent[] = [{ type: 'PLAYER_FORFEITED', playerId, reason: 'LEFT' }];
    const remaining = activePlayers(next);
    if (remaining.length <= 1) {
      const finished = finish(next, remaining.map((p) => p.id), 'LAST_PLAYER_STANDING', ctx.now);
      return { state: finished.state, events: [...events, ...finished.events] };
    }
    if (currentPlayer(state)?.id === playerId) {
      next = { ...next, turnIndex: nextActiveIndex(next.players, state.turnIndex), chain: 0, turnDeadlineAt: turnDeadline(next, ctx.now) };
    }
    return { state: next, events };
  },

  getPublicState(state) {
    const last = state.moves.at(-1);
    return {
      phase: state.phase,
      config: state.config,
      gridSize: state.gridSize,
      players: state.players.map((p) => ({ id: p.id, seat: p.seat, status: p.status, boxes: boxesOf(state, p.id) })),
      lines: lineOwners(state.gridSize, state.moves),
      boxes: boxOwners(state.gridSize, state.moves),
      lastMove: last ? { sequence: state.moves.length, line: last.line, playerId: last.playerId, boxes: [...last.boxes], auto: last.auto } : null,
      moveCount: state.moves.length,
      currentPlayerId: currentPlayer(state)?.id ?? null,
      chain: state.chain,
      turnDeadlineAt: state.turnDeadlineAt,
      startedAt: state.startedAt,
      finishedAt: state.finishedAt,
      winnerIds: state.winnerIds,
      finishReason: state.finishReason,
    };
  },

  getPrivateState(state, playerId) {
    const player = state.players.find((p) => p.id === playerId);
    return player ? { playerId, status: player.status } : null;
  },

  isComplete(state) {
    return state.phase === 'FINISHED';
  },

  calculateResults(state): GameResults {
    if (state.phase !== 'FINISHED' || !state.finishReason) throw new Error('Connect Square game is not finished');
    return {
      endReason: state.finishReason,
      standings: rankStandings(state),
      summary: {
        winnerIds: state.winnerIds,
        sharedVictory: state.winnerIds.length > 1,
        gridSize: state.gridSize,
        moveCount: state.moves.length,
        lines: lineOwners(state.gridSize, state.moves),
        boxes: boxOwners(state.gridSize, state.moves),
        seats: Object.fromEntries(state.players.map((p) => [p.id, p.seat])),
      },
    };
  },

  restoreState(snapshot) {
    const raw = snapshot as { schemaVersion?: unknown } | null;
    if (raw?.schemaVersion !== SQUARES_STATE_SCHEMA_VERSION) {
      throw new Error(`Unsupported Connect Square state schema version: ${String(raw?.schemaVersion)}`);
    }
    const state = SquaresStateSnapshotSchema.parse(snapshot) as SquaresState;
    // Box ownership must agree with the lines: replay the moves rather than trust storage.
    const drawn = new Set<number>();
    const moves = state.moves.map((m) => {
      const boxes = boxesCompletedBy(state.gridSize, drawn, m.line);
      drawn.add(m.line);
      return { ...m, boxes };
    });
    return { ...state, moves, players: [...state.players].sort((a, b) => a.seat - b.seat) };
  },

  getNextDeadline(state) {
    if (state.phase !== 'PLAYING' || state.turnDeadlineAt === null) return null;
    return { at: state.turnDeadlineAt, action: { type: 'TURN_TIMEOUT' } };
  },
};
