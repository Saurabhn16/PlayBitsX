import {
  countLinesByKind,
  type BingoConfig,
  type BingoPrivateState,
  type BingoPublicState,
} from '@bitlobby/contracts/games/bingo';
import type { GameContext, GameEngine, GameResults, GameTransition } from '@bitlobby/game-sdk';
import { generateBoard, reshuffleBoard } from './board/board';
import {
  activePlayers,
  calledSet,
  completedLineIds,
  currentPlayer,
  findWinners,
  firstActiveIndexFrom,
  nextActiveIndex,
  rankStandings,
  uncalledNumbers,
} from './bingo.rules';
import {
  BINGO_STATE_SCHEMA_VERSION,
  MAX_CONSECUTIVE_TIMEOUTS,
  MAX_SHUFFLES,
  type BingoAction,
  type BingoDomainEvent,
  type BingoPlayer,
  type BingoPlayerState,
  type BingoState,
} from './bingo.types';
import { BingoStateSnapshotSchema, validateBingoAction } from './bingo.validation';

type Transition = GameTransition<BingoState, BingoDomainEvent>;

const turnDeadline = (state: BingoState, now: number) => now + state.config.turnTimeLimitSeconds * 1000;

function withPlayer(state: BingoState, playerId: string, update: (p: BingoPlayer) => BingoPlayer): BingoState {
  return { ...state, players: state.players.map((p) => (p.id === playerId ? update(p) : p)) };
}

function finish(state: BingoState, winnerIds: string[], reason: BingoState['finishReason'] & string, now: number): Transition {
  return {
    state: { ...state, phase: 'FINISHED', winnerIds, finishReason: reason, finishedAt: now, phaseDeadlineAt: null },
    events: [{ type: 'GAME_FINISHED', winnerIds, reason }],
  };
}

function startPlaying(state: BingoState, auto: boolean, now: number): Transition {
  const turnIndex = firstActiveIndexFrom(state.players, state.turnIndex);
  const next: BingoState = {
    ...state,
    phase: 'PLAYING',
    turnIndex,
    startedPlayingAt: now,
    phaseDeadlineAt: turnDeadline(state, now),
  };
  return { state: next, events: [{ type: 'GAME_STARTED', firstPlayerId: state.players[turnIndex]!.id, auto }] };
}

/** Calls a number for the current player, updates every board, then advances or finishes. */
function applyCall(state: BingoState, number: number, auto: boolean, now: number): Transition {
  const caller = currentPlayer(state)!;
  const calls = [...state.calls, { number, calledBy: caller.id, auto, at: now }];
  const called = new Set(calls.map((c) => c.number));
  const lineEvents: BingoDomainEvent[] = [];

  const players = state.players.map((p) => {
    let next = p;
    if (p.id === caller.id) {
      next = { ...next, consecutiveTimeouts: auto ? p.consecutiveTimeouts + 1 : 0 };
    }
    if (p.status !== 'ACTIVE') return next;
    const lines = completedLineIds(p.board, called);
    const newLineIds = lines.filter((id) => !p.completedLines.includes(id));
    if (newLineIds.length === 0) return next;
    lineEvents.push({ type: 'LINES_COMPLETED', playerId: p.id, newLineIds, totalLines: lines.length });
    return { ...next, completedLines: lines };
  });

  let next: BingoState = { ...state, calls, players };
  const events: BingoDomainEvent[] = [];
  const callEvent = (nextPlayerId: string | null, turnDeadlineAt: number | null): BingoDomainEvent => ({
    type: 'NUMBER_CALLED',
    number,
    calledBy: caller.id,
    auto,
    sequence: calls.length,
    nextPlayerId,
    turnDeadlineAt,
  });

  const winners = findWinners(next);
  if (winners.length > 0) {
    const finished = finish(next, winners, 'LINES_COMPLETED', now);
    return { state: finished.state, events: [callEvent(null, null), ...lineEvents, ...finished.events] };
  }

  // A player who keeps timing out is removed so idle players cannot stall the game.
  const callerAfter = next.players.find((p) => p.id === caller.id)!;
  if (auto && callerAfter.consecutiveTimeouts >= MAX_CONSECUTIVE_TIMEOUTS) {
    next = withPlayer(next, caller.id, (p) => ({ ...p, status: 'FORFEITED' }));
    events.push({ type: 'PLAYER_FORFEITED', playerId: caller.id, reason: 'IDLE' });
    const remaining = activePlayers(next);
    if (remaining.length <= 1) {
      const finished = finish(next, remaining.map((p) => p.id), 'LAST_PLAYER_STANDING', now);
      return { state: finished.state, events: [callEvent(null, null), ...lineEvents, ...events, ...finished.events] };
    }
  }

  const turnIndex = nextActiveIndex(next.players, state.turnIndex);
  const deadline = turnDeadline(next, now);
  next = { ...next, turnIndex, phaseDeadlineAt: deadline };
  return { state: next, events: [callEvent(next.players[turnIndex]!.id, deadline), ...lineEvents, ...events] };
}

export const bingoEngine: GameEngine<
  BingoConfig,
  BingoState,
  BingoAction,
  BingoDomainEvent,
  BingoPublicState,
  BingoPrivateState,
  BingoPlayerState
> = {
  initialize({ hostId, players, config, matchNumber }, ctx) {
    if (players.length < 2) throw new Error('Bingo needs at least 2 players');
    const ordered = [...players].sort((a, b) => a.seat - b.seat);
    return {
      schemaVersion: BINGO_STATE_SCHEMA_VERSION,
      phase: 'SETUP',
      hostId,
      config,
      players: ordered.map((p) => ({
        id: p.id,
        seat: p.seat,
        status: 'ACTIVE',
        board: generateBoard(ctx.random),
        completedLines: [],
        shuffleCount: 0,
        consecutiveTimeouts: 0,
      })),
      // Who calls first rotates with every rematch in the room.
      turnIndex: (Math.max(1, matchNumber) - 1) % ordered.length,
      calls: [],
      phaseDeadlineAt: ctx.now + config.setupTimeLimitSeconds * 1000,
      startedPlayingAt: null,
      finishedAt: null,
      winnerIds: [],
      finishReason: null,
    };
  },

  createPlayerState(_player, _config, ctx) {
    return { board: generateBoard(ctx.random) };
  },

  validateAction: validateBingoAction,

  processAction(state, action, actor, ctx: GameContext) {
    switch (action.type) {
      case 'SHUFFLE_BOARD': {
        const playerId = actor.kind === 'player' ? actor.playerId : '';
        return {
          state: withPlayer(state, playerId, (p) => ({
            ...p,
            board: reshuffleBoard(p.board, ctx.random),
            shuffleCount: p.shuffleCount + 1,
          })),
          events: [{ type: 'BOARD_SHUFFLED', playerId }],
        };
      }
      case 'START_GAME':
        return startPlaying(state, false, ctx.now);
      case 'SETUP_TIMEOUT':
        return startPlaying(state, true, ctx.now);
      case 'CALL_NUMBER':
        return applyCall(state, action.number, false, ctx.now);
      case 'TURN_TIMEOUT': {
        const options = uncalledNumbers(state);
        const number = options[Math.floor(ctx.random() * options.length)]!;
        return applyCall(state, number, true, ctx.now);
      }
    }
  },

  removePlayer(state, playerId, ctx) {
    const player = state.players.find((p) => p.id === playerId);
    if (state.phase === 'FINISHED' || !player || player.status !== 'ACTIVE') return { state, events: [] };

    let next = withPlayer(state, playerId, (p) => ({ ...p, status: 'FORFEITED' }));
    const events: BingoDomainEvent[] = [{ type: 'PLAYER_FORFEITED', playerId, reason: 'LEFT' }];
    const remaining = activePlayers(next);
    if (remaining.length <= 1) {
      const finished = finish(next, remaining.map((p) => p.id), 'LAST_PLAYER_STANDING', ctx.now);
      return { state: finished.state, events: [...events, ...finished.events] };
    }
    if (next.hostId === playerId) next = { ...next, hostId: remaining[0]!.id };
    if (next.phase === 'PLAYING' && currentPlayer(state)?.id === playerId) {
      next = { ...next, turnIndex: nextActiveIndex(next.players, state.turnIndex), phaseDeadlineAt: turnDeadline(next, ctx.now) };
    }
    return { state: next, events };
  },

  getPublicState(state) {
    return {
      phase: state.phase,
      hostId: state.hostId,
      config: state.config,
      players: state.players.map((p) => ({
        id: p.id,
        seat: p.seat,
        status: p.status,
        completedLines: p.completedLines.length,
        lines: countLinesByKind(p.completedLines),
      })),
      currentPlayerId: currentPlayer(state)?.id ?? null,
      startingPlayerId: state.phase === 'SETUP' ? (state.players[firstActiveIndexFrom(state.players, state.turnIndex)]?.id ?? null) : null,
      calls: state.calls.map((c, i) => ({ sequence: i + 1, number: c.number, calledBy: c.calledBy, auto: c.auto })),
      phaseDeadlineAt: state.phaseDeadlineAt,
      winnerIds: state.winnerIds,
      finishReason: state.finishReason,
      startedPlayingAt: state.startedPlayingAt,
      finishedAt: state.finishedAt,
      revealedBoards:
        state.phase === 'FINISHED' ? Object.fromEntries(state.players.map((p) => [p.id, [...p.board]])) : null,
    };
  },

  getPrivateState(state, playerId) {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return null;
    return {
      playerId,
      status: player.status,
      board: [...player.board],
      completedLineIds: [...player.completedLines],
      shufflesRemaining: state.phase === 'SETUP' && player.status === 'ACTIVE' ? MAX_SHUFFLES - player.shuffleCount : 0,
    };
  },

  isComplete(state) {
    return state.phase === 'FINISHED';
  },

  calculateResults(state): GameResults {
    if (state.phase !== 'FINISHED' || !state.finishReason) throw new Error('Bingo game is not finished');
    return {
      endReason: state.finishReason,
      standings: rankStandings(state),
      summary: {
        winnerIds: state.winnerIds,
        sharedVictory: state.winnerIds.length > 1,
        winningLines: state.config.winningLines,
        totalCalls: state.calls.length,
        calledNumbers: state.calls.map((c) => c.number),
        boards: Object.fromEntries(state.players.map((p) => [p.id, p.board])),
      },
    };
  },

  restoreState(snapshot) {
    const raw = snapshot as { schemaVersion?: unknown } | null;
    // Future schema versions add migrations here, e.g. `if (raw.schemaVersion === 1) raw = migrateV1toV2(raw)`.
    if (raw?.schemaVersion !== BINGO_STATE_SCHEMA_VERSION) {
      throw new Error(`Unsupported Bingo state schema version: ${String(raw?.schemaVersion)}`);
    }
    const state = BingoStateSnapshotSchema.parse(snapshot) as BingoState;
    // Derived data must agree with the calls; recompute rather than trust storage.
    const called = calledSet(state);
    return {
      ...state,
      players: [...state.players]
        .sort((a, b) => a.seat - b.seat)
        .map((p) => (p.status === 'ACTIVE' ? { ...p, completedLines: completedLineIds(p.board, called) } : p)),
    };
  },

  getNextDeadline(state) {
    if (state.phaseDeadlineAt === null) return null;
    if (state.phase === 'SETUP') return { at: state.phaseDeadlineAt, action: { type: 'SETUP_TIMEOUT' } };
    if (state.phase === 'PLAYING') return { at: state.phaseDeadlineAt, action: { type: 'TURN_TIMEOUT' } };
    return null;
  },
};
