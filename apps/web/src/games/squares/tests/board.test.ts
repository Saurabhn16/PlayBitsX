import { lineCount } from '@bitlobby/contracts/games/squares';
import { describe, expect, it } from 'vitest';
import { hitArea, neighbourLine } from '../utilities/board';

// 3×3 grid: horizontal lines 0–11 (3 per dot row), vertical lines 12–23 (4 per box row).
describe('Connect Square board helpers', () => {
  it('arrow keys move to the nearest line in that direction and stop at the edge', () => {
    expect(neighbourLine(3, 0, 'ArrowRight')).toBe(1); // next line straight ahead
    expect(neighbourLine(3, 2, 'ArrowRight')).toBe(15); // end of the row: the right-edge vertical line
    expect(neighbourLine(3, 0, 'ArrowLeft')).toBe(12); // the left-edge vertical line
    expect(neighbourLine(3, 0, 'ArrowUp')).toBe(0); // already on the top edge
    expect(neighbourLine(3, 0, 'ArrowDown')).toBe(3); // the line straight below
    expect(neighbourLine(3, 12, 'ArrowRight')).toBe(13);
  });

  it('every line is reachable from line 0 with the arrow keys', () => {
    for (let n = 3; n <= 7; n++) {
      const seen = new Set([0]);
      const queue = [0];
      while (queue.length) {
        const line = queue.shift()!;
        for (const d of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const) {
          const next = neighbourLine(n, line, d);
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      expect(seen.size).toBe(lineCount(n));
    }
  });

  it('tap areas are diamonds around each line', () => {
    expect(hitArea(3, 0).split(' ')).toHaveLength(4);
  });
});
