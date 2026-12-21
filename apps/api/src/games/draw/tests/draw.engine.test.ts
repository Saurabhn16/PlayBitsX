import { DRAW_CHOOSE_SECONDS, DRAW_DEFAULT_CONFIG, DrawEvents, normaliseGuess, type DrawConfig } from '@bitlobby/contracts/games/draw';
import { GameRegistry, type GameActor, type GameContext } from '@bitlobby/game-sdk';
import { describe, expect, it } from 'vitest';
import { drawEngine } from '../draw.engine';
import { drawEventBindings } from '../draw.events';
import { drawGame } from '../draw.module';
import { drawerPoints, guessPoints, levenshtein, maskOf } from '../draw.rules';
import { DRAW_WORDS } from '../draw.words';
import { FIRST_TURN_GRACE_MS, type DrawAction, type DrawDomainEvent, type DrawState } from '../draw.types';

const T0 = 1_700_000_000_000;
const ctx = (now = T0, random = () => 0): GameContext => ({ now, random });
const system: GameActor = { kind: 'system' };
const as = (playerId: string): GameActor => ({ kind: 'player', playerId });

function newGame(players = 3, config: Partial<DrawConfig> = {}) {
  return drawEngine.initialize(
    {
      sessionId: 's1',
      hostId: 'p1',
      players: Array.from({ length: players }, (_, i) => ({ id: `p${i + 1}`, seat: i, displayName: `P${i + 1}` })),
      config: { ...DRAW_DEFAULT_CONFIG, ...config },
      matchNumber: 1,
    },
    ctx(),
  );
}

function act(state: DrawState, action: DrawAction, actor: GameActor, now = T0) {
  const validation = drawEngine.validateAction(state, action, actor, ctx(now));
  if (!validation.ok) throw new Error(validation.code);
  return drawEngine.processAction(state, action, actor, ctx(now));
}

/** p1 picks the easy word; returns the state and the word. */
function drawing(config: Partial<DrawConfig> = {}, players = 3) {
  const state = act(newGame(players, config), { type: 'CHOOSE_WORD', index: 0 }, as('p1')).state;
  return { state, word: state.word! };
}

const feedTo = (events: readonly DrawDomainEvent[]) => events.filter((e) => e.type === 'FEED').map((e) => (e.type === 'FEED' ? [e.message.kind, e.to] : []));

describe('words and matching', () => {
  it('has an original list of about 1,500 words, each once', () => {
    const all = [...DRAW_WORDS.easy, ...DRAW_WORDS.medium, ...DRAW_WORDS.hard];
    expect(all.length).toBeGreaterThan(1_400);
    expect(new Set(all).size).toBe(all.length);
    expect(all.every((w) => /^[a-z]+( [a-z]+)*$/.test(w))).toBe(true);
  });

  it('ignores case, accents, punctuation and extra spaces; "one letter off" is close', () => {
    expect(normaliseGuess('  Ice-Créam! ')).toBe('ice cream');
    expect(levenshtein('giraffe', 'girafe')).toBe(1);
    expect(maskOf('ice cream', [1])).toBe('_c_ _____');
    expect(guessPoints(80_000, 80_000, 0)).toBe(550);
    expect(guessPoints(0, 80_000, 2)).toBe(100);
    expect(drawerPoints(9)).toBe(400);
  });
});

describe('turns', () => {
  it('offers the first drawer three words, one of each difficulty, seen only by them', () => {
    const state = newGame();
    expect(state).toMatchObject({ phase: 'CHOOSING', turn: 0, phaseEndsAt: T0 + DRAW_CHOOSE_SECONDS * 1000 + FIRST_TURN_GRACE_MS });
    expect(state.choices.map((c) => c.difficulty)).toEqual(['easy', 'medium', 'hard']);
    expect(drawEngine.getPrivateState(state, 'p1')!.choices).toHaveLength(3);
    expect(drawEngine.getPrivateState(state, 'p2')!.choices).toEqual([]);
    expect(() => act(state, { type: 'CHOOSE_WORD', index: 0 }, as('p2'))).toThrow('NOT_YOUR_TURN');
  });

  it('picks a word by itself when the drawer does not, and reveals hint letters at 50% and 75%', () => {
    let state = act(newGame(3, { drawSeconds: 80 }), { type: 'ADVANCE' }, system, T0 + 20_000).state;
    expect(state.phase).toBe('DRAWING');
    state = { ...state, word: 'elephant' };
    const pub = () => drawEngine.getPublicState(state).mask;
    expect(pub()).toBe('________');
    expect(drawEngine.getNextDeadline!(state)!.at).toBe(T0 + 20_000 + 40_000);
    state = act(state, { type: 'ADVANCE' }, system, T0 + 60_000).state;
    expect(pub()!.replace(/_/g, '')).toHaveLength(1);
    state = act(state, { type: 'ADVANCE' }, system, T0 + 80_000).state;
    expect(pub()!.replace(/_/g, '')).toHaveLength(2);
    expect(drawEngine.getNextDeadline!(state)!.at).toBe(T0 + 100_000);
    state = act(state, { type: 'ADVANCE' }, system, T0 + 100_000).state;
    expect(state).toMatchObject({ phase: 'REVEAL', lastTurnReason: 'TIME_UP' });
  });

  it('scores guesses by time and order, keeps the word secret, and ends the turn when everyone has it', () => {
    const { state, word } = drawing({}, 4);
    const wrong = act(state, { type: 'GUESS', text: 'zzzz' }, as('p2'), T0 + 1000);
    expect(feedTo(wrong.events)).toEqual([['guess', 'all']]);
    const close = act(state, { type: 'GUESS', text: `${word}x` }, as('p2'), T0 + 1000);
    if (word.length >= 4) expect(feedTo(close.events)).toEqual([['close', ['p2']]]);

    const first = act(state, { type: 'GUESS', text: word.toUpperCase() }, as('p2'), T0 + 40_000);
    const correct = first.events[0]!;
    expect(correct).toMatchObject({ type: 'FEED', message: { kind: 'correct', playerId: 'p2', points: 350 }, to: 'all' });
    expect(JSON.stringify(first.events)).not.toContain(word);
    expect(first.state.players.find((p) => p.id === 'p1')!.score).toBe(60);
    expect(drawEngine.getPrivateState(first.state, 'p2')!.word).toBe(word);
    expect(drawEngine.getPrivateState(first.state, 'p3')!.word).toBeNull();

    const chat = act(first.state, { type: 'GUESS', text: 'easy one' }, as('p2'), T0 + 41_000);
    expect(feedTo(chat.events)).toEqual([['chat', ['p1', 'p2']]]);

    let s = act(first.state, { type: 'GUESS', text: word }, as('p3'), T0 + 42_000).state;
    const last = act(s, { type: 'GUESS', text: word }, as('p4'), T0 + 43_000);
    s = last.state;
    expect(s).toMatchObject({ phase: 'REVEAL', lastTurnReason: 'ALL_GUESSED' });
    expect(last.events.at(-1)).toMatchObject({ type: 'TURN_ENDED', record: { word, drawerId: 'p1' } });
    expect(s.players.find((p) => p.id === 'p1')!.score).toBe(180);
    expect(drawEngine.getPublicState(s).word).toBe(word);

    const next = act(s, { type: 'ADVANCE' }, system, s.phaseEndsAt!).state;
    expect(next).toMatchObject({ phase: 'CHOOSING', turn: 1 });
    expect(drawEngine.getPublicState(next).drawerId).toBe('p2');
  });

  it('plays every round, then finishes with the top scorer winning', () => {
    let state = newGame(3, { rounds: 2 });
    let now = T0;
    for (let t = 0; t < 6; t++) {
      state = act(state, { type: 'CHOOSE_WORD', index: 0 }, as(drawEngine.getPublicState(state).drawerId!), now).state;
      if (t === 0) state = act(state, { type: 'GUESS', text: state.word! }, as('p2'), now).state;
      now = state.phaseEndsAt!;
      state = act(state, { type: 'ADVANCE' }, system, now).state;
      state = act(state, { type: 'ADVANCE' }, system, state.phaseEndsAt!).state;
    }
    expect(state).toMatchObject({ phase: 'FINISHED', finishReason: 'ROUNDS_COMPLETE', winnerIds: ['p2'] });
    expect(new Set(state.usedWords).size).toBe(6);
    const results = drawEngine.calculateResults(state);
    expect(results.standings[0]).toMatchObject({ playerId: 'p2', placement: 1, outcome: 'WIN', score: 550 });
    expect(drawEngine.getPublicState(state).gallery).toHaveLength(6);
  });

  it('a drawer who leaves ends the turn; too few players ends the game', () => {
    const { state } = drawing({}, 4);
    const left = drawEngine.removePlayer(state, 'p1', ctx(T0 + 5_000));
    expect(left.state).toMatchObject({ phase: 'REVEAL', lastTurnReason: 'DRAWER_LEFT' });
    let s = drawEngine.removePlayer(left.state, 'p2', ctx()).state;
    s = drawEngine.removePlayer(s, 'p3', ctx()).state;
    expect(s).toMatchObject({ phase: 'FINISHED', finishReason: 'NOT_ENOUGH_PLAYERS', winnerIds: ['p4'] });
  });
});

describe('canvas relay', () => {
  it('lets only the drawer draw, and saves each turn drawing from the relayed strokes', () => {
    const { state } = drawing();
    const relay = drawGame.relay!;
    const stroke = (id: number, p: number[]) => relay.events[DrawEvents.stroke]!.parse({ id, c: 3, w: 1, p });
    expect(relay.events[DrawEvents.stroke]!.authorize(state, 'p1')).toBe(true);
    expect(relay.events[DrawEvents.stroke]!.authorize(state, 'p2')).toBe(false);
    expect(() => stroke(1, [1, 2, 3])).toThrow();
    expect(relay.bufferKey(state)).toBe('0');

    const ended = act(state, { type: 'ADVANCE' }, system, state.phaseEndsAt!).state;
    expect(relay.bufferKey(ended)).toBeNull();
    expect(relay.events[DrawEvents.stroke]!.authorize(ended, 'p1')).toBe(false);
    const message = (event: string, data: unknown, group: number | null = null) => ({ event, from: 'p1', data, group });
    const save = relay.archive!('0', [
      message(DrawEvents.stroke, stroke(1, [10, 10, 20, 20]), 1),
      message(DrawEvents.stroke, stroke(1, [30, 30]), 1),
      message(DrawEvents.fill, { x: 400, y: 300, c: 6 }),
    ])!;
    expect(save).toEqual({
      type: 'SAVE_DRAWING',
      turn: 0,
      drawing: { items: [{ c: 3, w: 1, p: [10, 10, 20, 20, 30, 30] }, { fill: true, x: 400, y: 300, c: 6 }] },
    });
    const saved = act(ended, save, system).state;
    expect(saved.turns[0]!.drawing).toEqual(save.type === 'SAVE_DRAWING' ? save.drawing : null);
    expect(() => act(saved, save, system)).toThrow('NOTHING_TO_SAVE');
  });
});

describe('module', () => {
  it('restores a snapshot, maps feed events per viewer and registers with the SDK', () => {
    const { state } = drawing();
    expect(drawEngine.restoreState!(JSON.parse(JSON.stringify(state)))).toEqual(state);
    const emissions = drawEventBindings.outbound({ type: 'FEED', message: { kind: 'close', playerId: 'p2', text: 'x' }, to: ['p2'] }, state);
    expect(emissions).toEqual([{ event: DrawEvents.feed, to: { playerId: 'p2' }, payload: { kind: 'close', playerId: 'p2', text: 'x' } }]);
    const registry = new GameRegistry();
    registry.register(drawGame);
    expect(registry.get('draw').maxPlayers).toBe(10);
  });
});
