import { describe, expect, it } from 'vitest';
import { hopPath, rotate, tokenPoint, trackPoint } from '../utilities/board';

describe('ludo board geometry', () => {
  it('lays out 52 distinct track squares, each next to the one before', () => {
    const points = Array.from({ length: 52 }, (_, i) => trackPoint(i));
    expect(new Set(points.map((p) => p.join())).size).toBe(52);
    for (let i = 0; i < 52; i++) {
      const [a, b] = [points[i]!, points[(i + 1) % 52]!];
      expect(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])).toBeLessThanOrEqual(2);
    }
  });

  it('puts each colour on its own start square, home column and base', () => {
    expect(tokenPoint(0, 0, 0)).toEqual([13.5, 6.5]);
    expect(tokenPoint(1, 0, 0)).toEqual(trackPoint(13));
    expect(tokenPoint(0, 50, 0)).toEqual([14.5, 7.5]);
    expect(tokenPoint(0, 51, 0)).toEqual([13.5, 7.5]);
    expect(tokenPoint(2, -1, 0)).toEqual(rotate([11, 2], 2));
    expect(rotate([3, 4], 4)).toEqual([3, 4]);
  });

  it('hops square by square, and bounces back from home', () => {
    expect(hopPath(-1, 6)).toEqual([0]);
    expect(hopPath(3, 3)).toEqual([4, 5, 6]);
    expect(hopPath(54, 3)).toEqual([55, 56, 55]);
  });
});
