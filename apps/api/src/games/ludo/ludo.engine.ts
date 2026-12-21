import {
  LUDO_TOKENS,
  LUDO_BASE,
  ludoColours,
  ludoTarget,
  type LudoConfig,
  type LudoFinishReason,
  type LudoMoveKind,
  type LudoPrivateState,
  type LudoPublicState,
} from '@bitlobby/contracts/games/ludo';
import type { GameContext, GameEngine, GameResults, GameTransition } from '@bitlobby/game-sdk';
import { capturesAt, currentPlayer, inPlay, legalTokens, mostAdvanced, nextActiveIndex, onlyOneChoice, rankStandings, tokensHome } from './ludo.rules';
import {
  FIRST_TURN_GRACE_MS,
  LUDO_STATE_SCHEMA_VERSION,
  MAX_CONSECUTIVE_TIMEOUTS,
  ONLY_MOVE_DELAY_MS,
  type LudoAction,
  type LudoDomainEvent,
  type LudoMoveRecord,
  type LudoPlayer,
  type LudoPlayerState,
  type LudoState,
} from './ludo.types';
import { LudoStateSnapshotSchema, validateLudoAction } from './ludo.validation';

type Transition = GameTransition<LudoState, LudoDomainEvent>;

const turnDeadline = (state: LudoState, now: number) => now + state.config.turnTimeLimitSeconds * 1000;
const rollDie = (ctx: GameContext) => 1 + Math.floor(ctx.random() * 6);

function withPlayer(state: LudoState, playerId: string, update: (p: LudoPlayer) => LudoPlayer): LudoState {
  return { ...state, players: state.players.map((p) => (p.id === playerId ? update(p) : p)) };
}

function endGame(state: LudoState, reason: LudoFinishReason, now: number): Transition {
  const remaining = inPlay(state);
  const winnerIds = state.finishOrder.length > 0 ? [state.finishOrder[0]!] : remaining.map((p) => p.id).slice(0, 1);
  return {
    state: { ...state, phase: 'FINISHED', winnerIds, finishReason: reason, finishedAt: now, turnDeadlineAt: null, autoMoveAt: null, dice: null },
    events: [{ type: 'GAME_FINISHED', winnerIds, reason }],
  };
}

/** Hands the turn on (or back, for a bonus roll) after a resolved roll. */
function nextTurn(state: LudoState, keepTurn: boolean, now: number): LudoState {
  const keeps = keepTurn && state.players[state.turnIndex]!.status === 'ACTIVE';
  return {
    ...state,
    turnIndex: keeps ? state.turnIndex : nextActiveIndex(state.players, state.turnIndex),
    turnPhase: 'ROLL',
    dice: null,
    autoMoveAt: null,
    sixes: keeps ? state.sixes : 0,
    turnDeadlineAt: turnDeadline(state, now),
  };
}

/** Records a resolved roll, settles finishes and the end of the game, then moves the turn on. */
function resolve(state: LudoState, record: Omit<LudoMoveRecord, 'at'>, now: number): Transition {
  const move: LudoMoveRecord = { ...record, at: now };
  let next: LudoState = { ...state, moves: [...state.moves, move] };
  const made = (s: LudoState): LudoDomainEvent => ({
    type: 'MOVE_MADE',
    sequence: next.moves.length,
    move,
    nextPlayerId: s.phase === 'PLAYING' ? (s.players[s.turnIndex]?.id ?? null) : null,
    turnDeadlineAt: s.phase === 'PLAYING' ? s.turnDeadlineAt : null,
  });

  if (record.finished) {
    next = withPlayer(next, record.playerId, (p) => ({ ...p, status: 'FINISHED', finishedAt: now }));
    next = { ...next, finishOrder: [...next.finishOrder, record.playerId] };
    if (next.config.quickGame || inPlay(next).length <= 1) {
      const ended = endGame(next, next.config.quickGame ? 'QUICK_GAME' : 'ALL_HOME', now);
      return { state: ended.state, events: [made(ended.state), ...ended.events] };
    }
  }
  next = nextTurn(next, record.bonus, now);
  return { state: next, events: [made(next)] };
}

/** The current player rolls. Moves on at once when the roll allows nothing. */
function roll(state: LudoState, value: number, kind: LudoMoveKind, now: number): Transition {
  const player = currentPlayer(state)!;
  const sixes = value === 6 ? state.sixes + 1 : 0;
  const rolled = { ...state, sixes };
  const thirdSix = state.config.threeSixes && sixes >= 3;
  const legal = thirdSix ? [] : legalTokens(rolled, player, value);
  const event: LudoDomainEvent = { type: 'DICE_ROLLED', playerId: player.id, value, legalTokens: legal, kind };

  if (legal.length === 0) {
    const resolved = resolve(
      rolled,
      {
        playerId: player.id,
        roll: value,
        token: null,
        from: null,
        to: null,
        captured: [],
        kind,
        noMove: thirdSix ? 'THREE_SIXES' : 'NO_MOVE',
        // A 6 still earns another roll, unless it was the third.
        bonus: value === 6 && !thirdSix,
        finished: false,
      },
      now,
    );
    return { state: resolved.state, events: [event, ...resolved.events] };
  }

  return {
    state: {
      ...rolled,
      turnPhase: 'MOVE',
      dice: value,
      autoMoveAt: onlyOneChoice(player, legal) ? now + ONLY_MOVE_DELAY_MS : null,
      turnDeadlineAt: turnDeadline(state, now),
    },
    events: [event],
  };
}

/** Moves one token by the pending roll, capturing whatever it lands on. */
function moveToken(state: LudoState, token: number, kind: LudoMoveKind, now: number): Transition {
  const player = currentPlayer(state)!;
  const value = state.dice!;
  const from = player.tokens[token]!;
  const to = ludoTarget(from, value, state.config.overshootBounces)!;
  const captured = capturesAt(state, player, to);

  let next = withPlayer(state, player.id, (p) => ({
    ...p,
    tokens: p.tokens.map((t, i) => (i === token ? to : t)),
    captures: p.captures + captured.length,
  }));
  for (const c of captured) {
    next = withPlayer(next, c.playerId, (p) => ({ ...p, tokens: p.tokens.map((t, i) => (i === c.token ? LUDO_BASE : t)) }));
  }
  const finished = tokensHome(next.players[state.turnIndex]!) === LUDO_TOKENS;
  const bonus = !finished && (value === 6 || (captured.length > 0 && state.config.captureBonus));
  return resolve(next, { playerId: player.id, roll: value, token, from, to, captured, kind, noMove: null, bonus, finished }, now);
}

/** Takes a player out of the race; ends the game when one racer or none is left. */
function forfeit(state: LudoState, playerId: string, reason: 'LEFT' | 'IDLE', now: number): Transition {
  const wasCurrent = currentPlayer(state)?.id === playerId;
  let next = withPlayer(state, playerId, (p) => ({ ...p, status: 'FORFEITED' }));
  const events: LudoDomainEvent[] = [{ type: 'PLAYER_FORFEITED', playerId, reason }];
  if (inPlay(next).length <= 1) {
    const ended = endGame(next, 'LAST_PLAYER_STANDING', now);
    return { state: ended.state, events: [...events, ...ended.events] };
  }
  if (wasCurrent) next = nextTurn(next, false, now);
  return { state: next, events };
}

/** The server plays for a player whose time ran out: rolls if needed, then moves the most advanced token. */
function timeout(state: LudoState, ctx: GameContext): Transition {
  const playerId = currentPlayer(state)!.id;
  const counted = withPlayer(state, playerId, (p) => ({ ...p, consecutiveTimeouts: p.consecutiveTimeouts + 1 }));
  let step: Transition = { state: counted, events: [] };
  if (counted.turnPhase === 'ROLL') step = roll(counted, rollDie(ctx), 'TIMEOUT', ctx.now);
  const s = step.state;
  if (s.phase === 'PLAYING' && s.turnPhase === 'MOVE' && currentPlayer(s)?.id === playerId) {
    const moved = moveToken(s, mostAdvanced(currentPlayer(s)!, legalTokens(s, currentPlayer(s)!, s.dice!)), 'TIMEOUT', ctx.now);
    step = { state: moved.state, events: [...step.events, ...moved.events] };
  }
  const idle = step.state.players.find((p) => p.id === playerId)!;
  if (step.state.phase === 'PLAYING' && idle.status === 'ACTIVE' && idle.consecutiveTimeouts >= MAX_CONSECUTIVE_TIMEOUTS) {
    const out = forfeit(step.state, playerId, 'IDLE', ctx.now);
    step = { state: out.state, events: [...step.events, ...out.events] };
  }
  return step;
}

export const ludoEngine: GameEngine<LudoConfig, LudoState, LudoAction, LudoDomainEvent, LudoPublicState, LudoPrivateState, LudoPlayerState> = {
  initialize({ players, config, matchNumber }, ctx) {
    if (players.length < 2) throw new Error('Ludo needs at least 2 players');
    const ordered = [...players].sort((a, b) => a.seat - b.seat);
    const colours = ludoColours(ordered.length);
    return {
      schemaVersion: LUDO_STATE_SCHEMA_VERSION,
      phase: 'PLAYING',
      turnPhase: 'ROLL',
      config,
      players: ordered.map((p, i) => ({
        id: p.id,
        seat: p.seat,
        colour: colours[i]!,
        status: 'ACTIVE',
        tokens: Array<number>(LUDO_TOKENS).fill(LUDO_BASE),
        captures: 0,
        consecutiveTimeouts: 0,
        finishedAt: null,
      })),
      // Who rolls first rotates with every rematch in the room.
      turnIndex: (Math.max(1, matchNumber) - 1) % ordered.length,
      dice: null,
      sixes: 0,
      autoMoveAt: null,
      moves: [],
      turnDeadlineAt: ctx.now + config.turnTimeLimitSeconds * 1000 + FIRST_TURN_GRACE_MS,
      startedAt: ctx.now,
      finishedAt: null,
      finishOrder: [],
      winnerIds: [],
      finishReason: null,
    };
  },

  createPlayerState() {
    return {};
  },

  validateAction: validateLudoAction,

  processAction(state, action, actor, ctx) {
    // Any action by the player shows they are here.
    const present = actor.kind === 'player' ? withPlayer(state, actor.playerId, (p) => ({ ...p, consecutiveTimeouts: 0 })) : state;
    switch (action.type) {
      case 'ROLL':
        return roll(present, rollDie(ctx), 'PLAYER', ctx.now);
      case 'MOVE':
        return moveToken(present, action.token, 'PLAYER', ctx.now);
      case 'AUTO_MOVE': {
        const player = currentPlayer(state)!;
        return moveToken(state, legalTokens(state, player, state.dice!)[0]!, 'ONLY_MOVE', ctx.now);
      }
      case 'TURN_TIMEOUT':
        return timeout(state, ctx);
    }
  },

  removePlayer(state, playerId, ctx) {
    const player = state.players.find((p) => p.id === playerId);
    if (state.phase === 'FINISHED' || !player || player.status !== 'ACTIVE') return { state, events: [] };
    return forfeit(state, playerId, 'LEFT', ctx.now);
  },

  getPublicState(state) {
    const current = currentPlayer(state);
    const last = state.moves.at(-1);
    return {
      phase: state.phase,
      turnPhase: state.turnPhase,
      config: state.config,
      players: state.players.map((p) => ({
        id: p.id,
        seat: p.seat,
        colour: p.colour,
        status: p.status,
        tokens: [...p.tokens],
        home: tokensHome(p),
        captures: p.captures,
        place: state.finishOrder.includes(p.id) ? state.finishOrder.indexOf(p.id) + 1 : null,
      })),
      currentPlayerId: current?.id ?? null,
      dice: state.dice,
      sixes: state.sixes,
      legalTokens: current && state.turnPhase === 'MOVE' && state.dice !== null ? legalTokens(state, current, state.dice) : [],
      autoMoveAt: state.autoMoveAt,
      lastMove: last
        ? {
            sequence: state.moves.length,
            playerId: last.playerId,
            roll: last.roll,
            token: last.token,
            from: last.from,
            to: last.to,
            captured: last.captured,
            kind: last.kind,
            noMove: last.noMove,
            bonus: last.bonus,
            finished: last.finished,
          }
        : null,
      moveCount: state.moves.length,
      turnDeadlineAt: state.turnDeadlineAt,
      startedAt: state.startedAt,
      finishedAt: state.finishedAt,
      finishOrder: state.finishOrder,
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
    if (state.phase !== 'FINISHED' || !state.finishReason) throw new Error('Ludo game is not finished');
    return {
      endReason: state.finishReason,
      standings: rankStandings(state),
      summary: {
        winnerIds: state.winnerIds,
        finishOrder: state.finishOrder,
        colours: Object.fromEntries(state.players.map((p) => [p.id, p.colour])),
        tokens: Object.fromEntries(state.players.map((p) => [p.id, p.tokens])),
        captures: Object.fromEntries(state.players.map((p) => [p.id, p.captures])),
        moveCount: state.moves.length,
      },
    };
  },

  restoreState(snapshot) {
    const raw = snapshot as { schemaVersion?: unknown } | null;
    if (raw?.schemaVersion !== LUDO_STATE_SCHEMA_VERSION) {
      throw new Error(`Unsupported Ludo state schema version: ${String(raw?.schemaVersion)}`);
    }
    const state = LudoStateSnapshotSchema.parse(snapshot) as LudoState;
    return { ...state, players: [...state.players].sort((a, b) => a.seat - b.seat) };
  },

  getNextDeadline(state) {
    if (state.phase !== 'PLAYING') return null;
    if (state.autoMoveAt !== null) return { at: state.autoMoveAt, action: { type: 'AUTO_MOVE' } };
    if (state.turnDeadlineAt === null) return null;
    return { at: state.turnDeadlineAt, action: { type: 'TURN_TIMEOUT' } };
  },
};

