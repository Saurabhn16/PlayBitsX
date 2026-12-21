import { lineCount, lineGeometry } from '@bitlobby/contracts/games/squares';

/** Board drawing units: one box is CELL wide; dots sit MARGIN inside the edge. */
export const CELL = 100;
export const MARGIN = 28;

export const boardSize = (n: number) => 2 * MARGIN + n * CELL;
export const dotX = (col: number) => MARGIN + col * CELL;
export const dotY = (row: number) => MARGIN + row * CELL;

/** Line midpoint in grid units (dot rows/cols). */
export function lineMidpoint(n: number, line: number): [number, number] {
  const { from, to } = lineGeometry(n, line);
  return [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
}

/**
 * Tap area for a line: the diamond between its two dots and the centres of the
 * boxes on either side. Together they tile the board, so every point picks the
 * nearest line, which makes thin lines easy to hit on a phone.
 */
export function hitArea(n: number, line: number): string {
  const { orientation, from, to } = lineGeometry(n, line);
  const [mr, mc] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const pts: (readonly [number, number])[] =
    orientation === 'H'
      ? [from, [mr - 0.5, mc], to, [mr + 0.5, mc]]
      : [from, [mr, mc - 0.5], to, [mr, mc + 0.5]];
  return pts.map(([r, c]) => `${dotX(c)},${dotY(r)}`).join(' ');
}

export type Direction = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
const VECTORS: Record<Direction, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/**
 * Keyboard movement: the nearest line whose midpoint lies in `direction`,
 * preferring lines straight ahead over ones off to the side. Stays put at the edge.
 */
export function neighbourLine(n: number, line: number, direction: Direction): number {
  const [r0, c0] = lineMidpoint(n, line);
  const [dr, dc] = VECTORS[direction];
  let best = line;
  let bestScore = Infinity;
  for (let other = 0; other < lineCount(n); other++) {
    if (other === line) continue;
    const [r, c] = lineMidpoint(n, other);
    const ahead = (r - r0) * dr + (c - c0) * dc;
    if (ahead <= 0.01) continue;
    const aside = Math.abs((r - r0) * dc) + Math.abs((c - c0) * dr);
    const score = ahead + 2 * aside;
    if (score < bestScore) {
      bestScore = score;
      best = other;
    }
  }
  return best;
}

/** Spoken description of a line, e.g. "Horizontal line in row 1, columns 2–3". */
export function describeLine(n: number, line: number): string {
  const { orientation, from, to } = lineGeometry(n, line);
  return orientation === 'H'
    ? `Horizontal line in row ${from[0] + 1}, between dots ${from[1] + 1} and ${to[1] + 1}`
    : `Vertical line in column ${from[1] + 1}, between dots ${from[0] + 1} and ${to[0] + 1}`;
}
