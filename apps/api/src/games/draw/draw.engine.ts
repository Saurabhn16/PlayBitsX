import {
  DRAW_CHOOSE_SECONDS,
  DRAW_REVEAL_SECONDS,
  normaliseGuess,
  type DrawConfig,
  type DrawFinishReason,
  type DrawPrivateState,
  type DrawPublicState,
  type DrawTurnEndReason,
} from '@bitlobby/contracts/games/draw';
import type { GameContext, GameEngine, GameResults, GameTransition } from '@bitlobby/game-sdk';
import {
  activePlayers,
  currentDrawer,
  drawerAt,
  drawerPoints,
  guessPoints,
  hasGuessed,
  hintTimes,
  levenshtein,
  maskOf,
  nextDeadline,
  nextHint,
  pickChoices,
  rankStandings,
  roundOf,
  turnsTotal,
} from './draw.rules';
import {
  DRAW_STATE_SCHEMA_VERSION,
  FIRST_TURN_GRACE_MS,
  type DrawAction,
  type DrawDomainEvent,
  type DrawPlayerState,
  type DrawState,
} from './draw.types';
import { DrawStateSnapshotSchema, validateDrawAction } from './draw.validation';

type Transition = GameTransition<DrawState, DrawDomainEvent>;

function finishGame(state: DrawState, reason: DrawFinishReason, now: number, events: DrawDomainEvent[] = []): Transition {
  const active = activePlayers(state);
  const best = Math.max(0, ...active.map((p) => p.score));
  const winnerIds = active.filter((p) => p.score === best).map((p) => p.id);
  return {
    state: { ...state, phase: 'FINISHED', phaseEndsAt: null, finishedAt: now, winnerIds, finishReason: reason, choices: [] },
    events: [...events, { type: 'GAME_FINISHED', winnerIds, reason }],
  };
}

/** Starts the first turn at or after `from` whose drawer is still playing, or ends the game. */
function startTurn(state: DrawState, from: number, ctx: GameContext, events: DrawDomainEvent[] = [], grace = 0): Transition {
  let turn = from;
  const active = new Set(activePlayers(state).map((p) => p.id));
  while (turn < turnsTotal(state) && !active.has(drawerAt(state, turn))) turn++;
  if (turn >= turnsTotal(state)) return finishGame(state, 'ROUNDS_COMPLETE', ctx.now, events);
  const choices = pickChoices(state.usedWords, ctx.random);
  return {
    state: {
      ...state,
      phase: 'CHOOSING',
      turn,
      choices,
      word: null,
      revealed: [],
      phaseEndsAt: ctx.now + DRAW_CHOOSE_SECONDS * 1000 + grace,
      drawStartedAt: null,
      guesses: [],
      turnPoints: {},
    },
    events,
  };
}

function chooseWord(state: DrawState, index: number, now: number): Transition {
  const { word } = state.choices[index]!;
  return {
    state: {
      ...state,
      phase: 'DRAWING',
      word,
      choices: [],
      usedWords: [...state.usedWords, word],
      drawStartedAt: now,
      phaseEndsAt: now + state.config.drawSeconds * 1000,
    },
    events: [],
  };
}

function endTurn(state: DrawState, reason: DrawTurnEndReason, ctx: GameContext): Transition {
  const drawerId = currentDrawer(state)!;
  // A drawer who left before choosing: nothing to reveal.
  if (!state.word) return startTurn({ ...state, lastTurnReason: reason }, state.turn + 1, ctx);
  const record = {
    turn: state.turn,
    round: roundOf(state, state.turn),
    drawerId,
    word: state.word,
    points: state.turnPoints,
    drawing: null,
    reason,
    endedAt: ctx.now,
  };
  return {
    state: { ...state, phase: 'REVEAL', turns: [...state.turns, record], lastTurnReason: reason, phaseEndsAt: ctx.now + DRAW_REVEAL_SECONDS * 1000 },
    events: [{ type: 'TURN_ENDED', record }],
  };
}

function guess(state: DrawState, playerId: string, text: string, ctx: GameContext): Transition {
  const drawerId = currentDrawer(state);
  const guessing = state.phase === 'DRAWING' && playerId !== drawerId && !hasGuessed(state, playerId);
  if (!guessing) {
    // Chat. While a word is in play, the drawer and players who guessed talk only among themselves.
    const inner = (state.phase === 'DRAWING' || state.phase === 'CHOOSING') && (playerId === drawerId || hasGuessed(state, playerId));
    const to = inner ? [...new Set([drawerId!, ...state.guesses.map((g) => g.playerId)])] : 'all';
    return { state, events: [{ type: 'FEED', message: { kind: 'chat', playerId, text, guessedOnly: inner || undefined }, to }] };
  }

  const attempt = normaliseGuess(text);
  const answer = normaliseGuess(state.word!);
  if (attempt !== answer) {
    const close = answer.length >= 4 && levenshtein(attempt, answer) === 1;
    return {
      state,
      events: [
        close
          ? { type: 'FEED', message: { kind: 'close', playerId, text }, to: [playerId] }
          : { type: 'FEED', message: { kind: 'guess', playerId, text }, to: 'all' },
      ],
    };
  }

  const points = guessPoints(state.phaseEndsAt! - ctx.now, state.config.drawSeconds * 1000, state.guesses.length);
  const guesses = [...state.guesses, { playerId, points, at: ctx.now }];
  const drawerGain = drawerPoints(guesses.length) - drawerPoints(state.guesses.length);
  const turnPoints = { ...state.turnPoints, [playerId]: points, [drawerId!]: (state.turnPoints[drawerId!] ?? 0) + drawerGain };
  const next: DrawState = {
    ...state,
    guesses,
    turnPoints,
    players: state.players.map((p) =>
      p.id === playerId ? { ...p, score: p.score + points } : p.id === drawerId ? { ...p, score: p.score + drawerGain } : p,
    ),
  };
  const events: DrawDomainEvent[] = [{ type: 'FEED', message: { kind: 'correct', playerId, points }, to: 'all' }];
  const waiting = activePlayers(next).filter((p) => p.id !== drawerId && !hasGuessed(next, p.id));
  if (waiting.length > 0) return { state: next, events };
  const ended = endTurn(next, 'ALL_GUESSED', ctx);
  return { state: ended.state, events: [...events, ...ended.events] };
}

function advance(state: DrawState, ctx: GameContext): Transition {
  switch (state.phase) {
    case 'CHOOSING':
      return chooseWord(state, Math.floor(ctx.random() * state.choices.length), ctx.now);
    case 'DRAWING': {
      if (ctx.now >= state.phaseEndsAt! - 100) return endTurn(state, 'TIME_UP', ctx);
      const due = hintTimes(state).filter((t) => t <= ctx.now + 100).length;
      let next = state;
      while (next.revealed.length < due) {
        const hint = nextHint(next, ctx.random);
        if (hint === null) break;
        next = { ...next, revealed: [...next.revealed, hint] };
      }
      // Make sure time moves on even if no letter could be shown.
      if (next.revealed.length < due) next = { ...next, revealed: [...next.revealed, -1] };
      return { state: next, events: [] };
    }
    case 'REVEAL':
      return startTurn(state, state.turn + 1, ctx);
    case 'FINISHED':
      return { state, events: [] };
  }
}

export const drawEngine: GameEngine<DrawConfig, DrawState, DrawAction, DrawDomainEvent, DrawPublicState, DrawPrivateState, DrawPlayerState> = {
  initialize({ players, config, matchNumber }, ctx) {
    if (players.length < 2) throw new Error('Draw & Guess needs at least 2 players');
    const ordered = [...players].sort((a, b) => a.seat - b.seat);
    // Who draws first rotates with every rematch in the room.
    const shift = (Math.max(1, matchNumber) - 1) % ordered.length;
    const order = [...ordered.slice(shift), ...ordered.slice(0, shift)].map((p) => p.id);
    const base: DrawState = {
      schemaVersion: DRAW_STATE_SCHEMA_VERSION,
      phase: 'CHOOSING',
      config,
      players: ordered.map((p) => ({ id: p.id, seat: p.seat, status: 'ACTIVE', score: 0 })),
      order,
      turn: 0,
      choices: [],
      word: null,
      revealed: [],
      phaseEndsAt: null,
      drawStartedAt: null,
      guesses: [],
      turnPoints: {},
      turns: [],
      usedWords: [],
      lastTurnReason: null,
      startedAt: ctx.now,
      finishedAt: null,
      winnerIds: [],
      finishReason: null,
    };
    return startTurn(base, 0, ctx, [], FIRST_TURN_GRACE_MS).state;
  },

  createPlayerState() {
    return {};
  },

  validateAction: validateDrawAction,

  processAction(state, action, actor, ctx) {
    switch (action.type) {
      case 'CHOOSE_WORD':
        return chooseWord(state, action.index, ctx.now);
      case 'GUESS':
        return guess(state, actor.kind === 'player' ? actor.playerId : '', action.text, ctx);
      case 'ADVANCE':
        return advance(state, ctx);
      case 'SAVE_DRAWING':
        return {
          state: { ...state, turns: state.turns.map((t) => (t.turn === action.turn && t.drawing === null ? { ...t, drawing: action.drawing } : t)) },
          events: [],
        };
    }
  },

  removePlayer(state, playerId, ctx) {
    const player = state.players.find((p) => p.id === playerId);
    if (state.phase === 'FINISHED' || !player || player.status !== 'ACTIVE') return { state, events: [] };
    const next: DrawState = { ...state, players: state.players.map((p) => (p.id === playerId ? { ...p, status: 'FORFEITED' } : p)) };
    const events: DrawDomainEvent[] = [{ type: 'PLAYER_FORFEITED', playerId }];
    if (activePlayers(next).length < 2) return finishGame(next, 'NOT_ENOUGH_PLAYERS', ctx.now, events);

    let step: Transition = { state: next, events: [] };
    if (currentDrawer(state) === playerId && state.phase !== 'REVEAL') {
      // The drawer left: the turn ends and its points stand.
      step = state.phase === 'DRAWING' ? endTurn(next, 'DRAWER_LEFT', ctx) : startTurn(next, state.turn + 1, ctx);
    } else if (state.phase === 'DRAWING') {
      const drawerId = currentDrawer(next);
      const waiting = activePlayers(next).filter((p) => p.id !== drawerId && !hasGuessed(next, p.id));
      if (waiting.length === 0 && next.guesses.length > 0) step = endTurn(next, 'ALL_GUESSED', ctx);
    }
    return { state: step.state, events: [...events, ...step.events] };
  },

  getPublicState(state) {
    const finished = state.phase === 'FINISHED';
    return {
      phase: state.phase,
      config: state.config,
      round: Math.min(roundOf(state, state.turn), state.config.rounds),
      turn: state.turn + 1,
      turnsTotal: turnsTotal(state),
      drawerId: currentDrawer(state),
      mask: state.phase === 'DRAWING' && state.word ? maskOf(state.word, state.revealed) : null,
      word: state.phase === 'REVEAL' ? (state.turns.at(-1)?.word ?? null) : null,
      phaseEndsAt: state.phaseEndsAt,
      drawStartedAt: state.drawStartedAt,
      players: state.players.map((p) => ({
        id: p.id,
        seat: p.seat,
        status: p.status,
        score: p.score,
        guessed: hasGuessed(state, p.id),
        turnPoints: state.turnPoints[p.id] ?? 0,
      })),
      guessedIds: state.guesses.map((g) => g.playerId),
      lastTurnReason: state.lastTurnReason,
      startedAt: state.startedAt,
      finishedAt: state.finishedAt,
      winnerIds: state.winnerIds,
      finishReason: state.finishReason,
      gallery: finished ? state.turns.map(({ turn, round, drawerId, word, drawing }) => ({ turn: turn + 1, round, drawerId, word, drawing })) : [],
    };
  },

  getPrivateState(state, playerId) {
    if (!state.players.some((p) => p.id === playerId)) return null;
    const drawing = currentDrawer(state) === playerId;
    const knows = drawing || hasGuessed(state, playerId);
    return {
      playerId,
      word: state.phase === 'DRAWING' && knows ? state.word : null,
      choices: drawing && state.phase === 'CHOOSING' ? state.choices : [],
    };
  },

  isComplete(state) {
    return state.phase === 'FINISHED';
  },

  calculateResults(state): GameResults {
    if (state.phase !== 'FINISHED' || !state.finishReason) throw new Error('Draw & Guess game is not finished');
    return {
      endReason: state.finishReason,
      standings: rankStandings(state),
      summary: {
        winnerIds: state.winnerIds,
        gallery: state.turns.map(({ turn, round, drawerId, word, drawing }) => ({ turn: turn + 1, round, drawerId, word, drawing })),
        scores: Object.fromEntries(state.players.map((p) => [p.id, p.score])),
      },
    };
  },

  restoreState(snapshot) {
    const raw = snapshot as { schemaVersion?: unknown } | null;
    if (raw?.schemaVersion !== DRAW_STATE_SCHEMA_VERSION) {
      throw new Error(`Unsupported Draw & Guess state schema version: ${String(raw?.schemaVersion)}`);
    }
    const state = DrawStateSnapshotSchema.parse(snapshot) as unknown as DrawState;
    return { ...state, players: [...state.players].sort((a, b) => a.seat - b.seat) };
  },

  getNextDeadline(state) {
    const at = nextDeadline(state);
    return at === null ? null : { at, action: { type: 'ADVANCE' } };
  },
};
