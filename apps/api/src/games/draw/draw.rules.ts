import { DrawFillSchema, DrawStrokeSchema, type Drawing, type DrawingItem, type DrawDifficulty } from '@bitlobby/contracts/games/draw';
import type { PlayerStanding, RelayMessage } from '@bitlobby/game-sdk';
import { DRAW_WORDS } from './draw.words';
import { MAX_DRAWING_POINTS, type DrawPlayer, type DrawState } from './draw.types';

export const activePlayers = (state: DrawState): DrawPlayer[] => state.players.filter((p) => p.status === 'ACTIVE');
export const turnsTotal = (state: DrawState): number => state.config.rounds * state.order.length;
export const roundOf = (state: DrawState, turn: number): number => Math.floor(turn / state.order.length) + 1;
export const drawerAt = (state: DrawState, turn: number): string => state.order[turn % state.order.length]!;
export const currentDrawer = (state: DrawState): string | null => (state.phase === 'FINISHED' ? null : drawerAt(state, state.turn));
export const hasGuessed = (state: DrawState, playerId: string): boolean => state.guesses.some((g) => g.playerId === playerId);

/** One easy, one medium and one hard word not used yet in this game. */
export function pickChoices(used: readonly string[], random: () => number): Array<{ word: string; difficulty: DrawDifficulty }> {
  const taken = new Set(used);
  return (['easy', 'medium', 'hard'] as const).map((difficulty) => {
    const pool = DRAW_WORDS[difficulty].filter((w) => !taken.has(w));
    const list = pool.length > 0 ? pool : DRAW_WORDS[difficulty];
    return { word: list[Math.floor(random() * list.length)]!, difficulty };
  });
}

/** "ice cream" with nothing revealed → "___ _____". */
export function maskOf(word: string, revealed: readonly number[]): string {
  return [...word].map((ch, i) => (/[a-z0-9]/i.test(ch) && !revealed.includes(i) ? '_' : ch)).join('');
}

const letterPositions = (word: string) => [...word].flatMap((ch, i) => (/[a-z0-9]/i.test(ch) ? [i] : []));

/** When hint letters are revealed: at 50% and 75% of the drawing time (one hint for short words). */
export function hintTimes(state: DrawState): number[] {
  if (!state.config.hints || state.drawStartedAt === null || !state.word) return [];
  const letters = letterPositions(state.word).length;
  const count = letters <= 2 ? 0 : letters <= 4 ? 1 : 2;
  const span = state.config.drawSeconds * 1000;
  return [0.5, 0.75].slice(0, count).map((f) => state.drawStartedAt! + Math.round(span * f));
}

/** A random letter not shown yet. */
export function nextHint(state: DrawState, random: () => number): number | null {
  const hidden = letterPositions(state.word ?? '').filter((i) => !state.revealed.includes(i));
  return hidden.length > 1 ? hidden[Math.floor(random() * hidden.length)]! : null;
}

/** When the next system step is due. */
export function nextDeadline(state: DrawState): number | null {
  if (state.phase === 'FINISHED' || state.phaseEndsAt === null) return null;
  if (state.phase !== 'DRAWING') return state.phaseEndsAt;
  const hint = hintTimes(state)[state.revealed.length];
  return hint !== undefined && hint < state.phaseEndsAt ? hint : state.phaseEndsAt;
}

/** 100–500 by time left, plus 50 for the first correct guess and 25 for the second. */
export function guessPoints(remainingMs: number, drawMs: number, order: number): number {
  const share = Math.min(1, Math.max(0, remainingMs / drawMs));
  return 100 + Math.round(400 * share) + (order === 0 ? 50 : order === 1 ? 25 : 0);
}

/** The drawer earns 60 for each correct guesser, at most 400 a turn. */
export const drawerPoints = (correct: number): number => Math.min(400, 60 * correct);

export function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = temp;
    }
  }
  return row[b.length]!;
}

/** Rebuilds a drawing from relayed strokes and fills, thinned to a size that is cheap to keep. */
export function drawingFromMessages(messages: readonly RelayMessage[]): Drawing {
  const items: Array<DrawingItem & { id?: number }> = [];
  for (const m of messages) {
    const stroke = DrawStrokeSchema.safeParse(m.data);
    if (stroke.success) {
      const last = items.at(-1);
      if (last && 'p' in last && last.id === stroke.data.id) last.p.push(...stroke.data.p);
      else items.push({ id: stroke.data.id, c: stroke.data.c, w: stroke.data.w, p: [...stroke.data.p] });
      continue;
    }
    const fill = DrawFillSchema.safeParse(m.data);
    if (fill.success) items.push({ fill: true, ...fill.data });
  }
  const total = items.reduce((n, it) => n + ('p' in it ? it.p.length / 2 : 0), 0);
  const step = Math.ceil(total / MAX_DRAWING_POINTS);
  return {
    items: items.map((it) => {
      if (!('p' in it)) return it;
      const { id: _id, ...stroke } = it;
      if (step <= 1) return stroke;
      const p: number[] = [];
      const n = stroke.p.length / 2;
      for (let i = 0; i < n; i++) if (i % step === 0 || i === n - 1) p.push(stroke.p[2 * i]!, stroke.p[2 * i + 1]!);
      return { ...stroke, p };
    }),
  };
}

export function rankStandings(state: DrawState): PlayerStanding[] {
  const winners = new Set(state.winnerIds);
  const active = activePlayers(state);
  const stats = (p: DrawPlayer) => ({
    drew: state.turns.filter((t) => t.drawerId === p.id).length,
    guessed: state.turns.filter((t) => t.drawerId !== p.id && (t.points[p.id] ?? 0) > 0).length,
  });
  const standings: PlayerStanding[] = active.map((p) => ({
    playerId: p.id,
    placement: 1 + active.filter((o) => o.score > p.score).length,
    outcome: winners.has(p.id) ? 'WIN' : 'LOSS',
    score: p.score,
    stats: stats(p),
  }));
  for (const p of state.players.filter((x) => x.status === 'FORFEITED')) {
    standings.push({ playerId: p.id, placement: active.length + 1, outcome: 'FORFEIT', score: p.score, stats: stats(p) });
  }
  return standings.sort((a, b) => a.placement - b.placement);
}
