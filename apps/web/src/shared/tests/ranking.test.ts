import { describe, expect, it } from 'vitest';
import { rankPositions } from '../components/scoreboard';

interface P {
  id: string;
  score: number;
  out?: boolean;
  seat: number;
}
const rank = (players: P[]) =>
  rankPositions(players, (p) => p.score, (p) => Boolean(p.out), (a, b) => a.seat - b.seat).map(({ item, position }) => [item.id, position]);

describe('rankPositions', () => {
  it('orders by score, shares tied positions and keeps seat order within a tie', () => {
    expect(
      rank([
        { id: 'a', score: 1, seat: 0 },
        { id: 'b', score: 3, seat: 1 },
        { id: 'c', score: 1, seat: 2 },
        { id: 'd', score: 0, seat: 3 },
      ]),
    ).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2],
      ['d', 4],
    ]);
  });

  it('puts forfeited players last and unranked, whatever their score', () => {
    expect(
      rank([
        { id: 'a', score: 9, seat: 0, out: true },
        { id: 'b', score: 0, seat: 1 },
      ]),
    ).toEqual([
      ['b', 1],
      ['a', null],
    ]);
  });
});
