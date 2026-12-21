import { describe, expect, it } from 'vitest';
import { fenAt, formatClock, material, movePairs } from '../utilities/chess';

describe('chess helpers', () => {
  it('counts captured pieces and the material balance', () => {
    const fen = fenAt(
      [
        { from: 'e2', to: 'e4', promotion: null },
        { from: 'd7', to: 'd5', promotion: null },
        { from: 'e4', to: 'd5', promotion: null },
      ],
      3,
    );
    expect(material(fen, 'w')).toEqual({ captured: ['p'], lost: [], balance: 1 });
    expect(material(fen, 'b').balance).toBe(-1);
  });

  it('pairs moves and formats clocks', () => {
    expect(movePairs(['e4', 'e5', 'Nf3'])).toEqual([
      { number: 1, white: 'e4', black: 'e5' },
      { number: 2, white: 'Nf3', black: null },
    ]);
    expect(formatClock(600_000)).toBe('10:00');
    expect(formatClock(61_200)).toBe('1:02');
    expect(formatClock(9_450)).toBe('9.4');
    expect(formatClock(-5)).toBe('0.0');
  });
});
