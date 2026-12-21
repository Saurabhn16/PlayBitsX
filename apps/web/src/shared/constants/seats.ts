/**
 * Seat colours used by board games (pieces, lines, boxes). Every colour comes
 * with its own shape, so nothing depends on telling colours apart.
 */
export type SeatShapeName = 'triangle' | 'circle' | 'square' | 'diamond' | 'star' | 'hexagon' | 'plus' | 'heart' | 'bolt' | 'ring';

export interface SeatStyle {
  name: string;
  color: string;
  shape: SeatShapeName;
}

export const SEAT_STYLES: readonly SeatStyle[] = [
  { name: 'Red', color: '#ef4444', shape: 'triangle' },
  { name: 'Green', color: '#22c55e', shape: 'circle' },
  { name: 'Yellow', color: '#eab308', shape: 'square' },
  { name: 'Blue', color: '#3b82f6', shape: 'diamond' },
  { name: 'Violet', color: '#a855f7', shape: 'star' },
  { name: 'Orange', color: '#f97316', shape: 'hexagon' },
  { name: 'Teal', color: '#14b8a6', shape: 'plus' },
  { name: 'Pink', color: '#ec4899', shape: 'heart' },
  { name: 'Lime', color: '#84cc16', shape: 'bolt' },
  { name: 'Sky', color: '#0ea5e9', shape: 'ring' },
];

export const seatStyle = (seat: number): SeatStyle => SEAT_STYLES[((seat % SEAT_STYLES.length) + SEAT_STYLES.length) % SEAT_STYLES.length]!;
