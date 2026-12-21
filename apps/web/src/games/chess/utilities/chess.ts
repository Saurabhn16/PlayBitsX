import type { ChessColour } from '@bitlobby/contracts/games/chess';
import { Chess } from 'chess.js';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
const START: Record<PieceType, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Pieces each side has captured, and the material balance from `colour`'s side. */
export function material(fen: string, colour: ChessColour): { captured: PieceType[]; lost: PieceType[]; balance: number } {
  const count = { w: { ...START, p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }, b: { ...START, p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 } };
  for (const ch of fen.split(' ')[0]!) {
    const type = ch.toLowerCase() as PieceType;
    if (type in START) count[ch === type ? 'b' : 'w'][type]++;
  }
  const other: ChessColour = colour === 'w' ? 'b' : 'w';
  const missing = (side: ChessColour) =>
    (['q', 'r', 'b', 'n', 'p'] as const).flatMap((t) => Array<PieceType>(Math.max(0, START[t] - count[side][t])).fill(t));
  const worth = (side: ChessColour) => (Object.keys(VALUE) as PieceType[]).reduce((s, t) => s + VALUE[t] * count[side][t], 0);
  return { captured: missing(other), lost: missing(colour), balance: worth(colour) - worth(other) };
}

/** The position after the first `plies` moves. */
export function fenAt(moves: ReadonlyArray<{ from: string; to: string; promotion: string | null }>, plies: number): string {
  const board = new Chess();
  for (const m of moves.slice(0, plies)) board.move({ from: m.from, to: m.to, promotion: m.promotion ?? undefined });
  return board.fen();
}

/** "1. e4 e5" pairs for the move list. */
export function movePairs(sans: readonly string[]): Array<{ number: number; white: string; black: string | null }> {
  return Array.from({ length: Math.ceil(sans.length / 2) }, (_, i) => ({ number: i + 1, white: sans[2 * i]!, black: sans[2 * i + 1] ?? null }));
}

/** m:ss, or s.t under 10 seconds. */
export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 10_000) return `${(Math.floor(safe / 100) / 10).toFixed(1)}`;
  const total = Math.ceil(safe / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
