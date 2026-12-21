import { LUDO_BASE, LUDO_HOME, LUDO_LAST_TRACK, LUDO_TRACK } from '@bitlobby/contracts/games/ludo';

/** A point on the 15 × 15 board: y (row) and x (column), cell centres at .5. */
export type Point = readonly [y: number, x: number];

/** Quarter turns clockwise around the board centre. */
export function rotate([y, x]: Point, turns: number): Point {
  let p: Point = [y, x];
  for (let i = 0; i < ((turns % 4) + 4) % 4; i++) p = [p[1], 15 - p[0]];
  return p;
}

// Colour 0 (red) sits bottom-left; the others are the same layout turned clockwise.
// The first 13 track squares, from red's start square up and round to the left arm.
const SEGMENT: Point[] = [
  [13.5, 6.5], [12.5, 6.5], [11.5, 6.5], [10.5, 6.5], [9.5, 6.5],
  [8.5, 5.5], [8.5, 4.5], [8.5, 3.5], [8.5, 2.5], [8.5, 1.5], [8.5, 0.5],
  [7.5, 0.5], [6.5, 0.5],
];
const HOME_COLUMN: Point[] = [[13.5, 7.5], [12.5, 7.5], [11.5, 7.5], [10.5, 7.5], [9.5, 7.5]];
const HOME_SPOT: Point = [8.4, 7.5];
const BASE_SLOTS: Point[] = [[11, 2], [11, 4], [13, 2], [13, 4]];

/** Centre of a shared track square (0..51). */
export const trackPoint = (square: number): Point => rotate(SEGMENT[square % 13]!, Math.floor(square / 13));

/** Where a token stands, before turning the board for the viewer. */
export function tokenPoint(colour: number, progress: number, token: number): Point {
  if (progress === LUDO_BASE) return rotate(BASE_SLOTS[token]!, colour);
  if (progress <= LUDO_LAST_TRACK) return trackPoint((colour * 13 + progress) % LUDO_TRACK);
  if (progress < LUDO_HOME) return rotate(HOME_COLUMN[progress - LUDO_LAST_TRACK - 1]!, colour);
  return rotate(HOME_SPOT, colour);
}

/** Every progress step a token passes through for a roll, for the hop animation (bouncing back from home). */
export function hopPath(from: number, roll: number): number[] {
  if (from === LUDO_BASE) return [0];
  return Array.from({ length: roll }, (_, i) => {
    const step = from + i + 1;
    return step > LUDO_HOME ? 2 * LUDO_HOME - step : step;
  });
}

/** The base area of a colour as a rectangle (x, y, width, height). */
export function baseRect(colour: number): { x: number; y: number; w: number; h: number } {
  const corners = [rotate([9, 0], colour), rotate([15, 6], colour)];
  const ys = corners.map((p) => p[0]);
  const xs = corners.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: 6, h: 6 };
}

/** Cells of a colour's home column. */
export const homeColumn = (colour: number): Point[] => HOME_COLUMN.map((p) => rotate(p, colour));

/** The centre triangle of a colour (points as x,y pairs for SVG). */
export function homeTriangle(colour: number): string {
  const pts: Point[] = [[9, 6], [9, 9], [7.5, 7.5]];
  return pts.map((p) => rotate(p, colour)).map(([y, x]) => `${x},${y}`).join(' ');
}
