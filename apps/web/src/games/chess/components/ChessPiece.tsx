import type { ChessColour } from '@bitlobby/contracts/games/chess';
import type { PieceType } from '../utilities/chess';

// PlayBits' own piece set: simple geometric silhouettes on a 100 × 100 grid.
const BASE = 'M22 80 H78 a4 4 0 0 1 4 4 V90 H18 V84 a4 4 0 0 1 4 -4 Z';
const SHAPES: Record<PieceType, string> = {
  p: `${BASE} M37 80 L43 50 H57 L63 80 Z M50 22 a12 12 0 1 1 0 24 a12 12 0 1 1 0 -24 Z M38 46 H62 a3 3 0 0 1 0 6 H38 a3 3 0 0 1 0 -6 Z`,
  r: `${BASE} M33 80 L36 42 H64 L67 80 Z M28 42 V20 H37 V28 H45 V20 H55 V28 H63 V20 H72 V42 Z`,
  n: `${BASE} M30 80 C30 64 38 56 47 49 L35 54 C28 57 22 50 27 43 L45 25 L49 13 L56 22 C71 28 76 52 71 80 Z`,
  b: `${BASE} M38 80 L42 57 H58 L62 80 Z M50 20 C64 31 67 45 59 57 H41 C33 45 36 31 50 20 Z M50 7 a5 5 0 1 1 0 10 a5 5 0 1 1 0 -10 Z`,
  q: `${BASE} M33 80 L38 54 H62 L67 80 Z M24 30 L37 54 H63 L76 30 L61 42 L50 20 L39 42 Z M24 20 a5 5 0 1 1 0 10 a5 5 0 1 1 0 -10 Z M50 10 a5 5 0 1 1 0 10 a5 5 0 1 1 0 -10 Z M76 20 a5 5 0 1 1 0 10 a5 5 0 1 1 0 -10 Z`,
  k: `${BASE} M34 80 L38 52 H62 L66 80 Z M31 52 C28 39 39 32 50 39 C61 32 72 39 69 52 Z M46 10 H54 V19 H62 V26 H54 V37 H46 V26 H38 V19 H46 Z`,
};
const DETAIL: Partial<Record<PieceType, string>> = {
  n: 'M46 33 a3 3 0 1 1 0 0.1 Z',
  b: 'M55 31 L45 44',
};

export function ChessPieceShape({ type, colour }: { type: PieceType; colour: ChessColour }) {
  const white = colour === 'w';
  return (
    <g>
      <path d={SHAPES[type]} fill={white ? '#f8fafc' : '#111827'} stroke={white ? '#0b1020' : '#e5e7eb'} strokeWidth={3} strokeLinejoin="round" fillRule="nonzero" />
      {DETAIL[type] && <path d={DETAIL[type]} fill="none" stroke={white ? '#0b1020' : '#e5e7eb'} strokeWidth={4} strokeLinecap="round" />}
    </g>
  );
}

/** A piece on its own, e.g. in the captured-pieces row. */
export function ChessPieceIcon({ type, colour, size = 16 }: { type: PieceType; colour: ChessColour; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <ChessPieceShape type={type} colour={colour} />
    </svg>
  );
}
