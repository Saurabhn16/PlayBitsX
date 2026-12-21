import { BINGO_LINES } from '@bitlobby/contracts/games/bingo';
import { describe, expect, it } from 'vitest';
import { generateBoard, isValidBoard, reshuffleBoard } from '../board/board';
import { completedLineIds } from '../bingo.rules';
import { seeded } from './helpers';

describe('Bingo board', () => {
  it('generates a permutation of 1..25', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const board = generateBoard(seeded(seed));
      expect(isValidBoard(board)).toBe(true);
    }
  });

  it('is deterministic for a given random source', () => {
    expect(generateBoard(seeded(7))).toEqual(generateBoard(seeded(7)));
    expect(generateBoard(seeded(7))).not.toEqual(generateBoard(seeded(8)));
  });

  it('reshuffles to a different, still valid layout', () => {
    const board = generateBoard(seeded(3));
    const next = reshuffleBoard(board, seeded(4));
    expect(isValidBoard(next)).toBe(true);
    expect(next).not.toEqual(board);
  });

  it('rejects invalid boards', () => {
    expect(isValidBoard([1, 2, 3])).toBe(false);
    expect(isValidBoard(Array.from({ length: 25 }, () => 1))).toBe(false);
    expect(isValidBoard(Array.from({ length: 25 }, (_, i) => i + 2))).toBe(false);
  });

  it('defines 12 distinct lines of 5 cells', () => {
    expect(BINGO_LINES).toHaveLength(12);
    expect(new Set(BINGO_LINES.map((l) => l.join(','))).size).toBe(12);
    for (const line of BINGO_LINES) expect(line).toHaveLength(5);
  });

  it('detects rows, columns and diagonals', () => {
    const board = Array.from({ length: 25 }, (_, i) => i + 1); // 1..25 row-major
    expect(completedLineIds(board, new Set([1, 2, 3, 4, 5]))).toEqual([0]); // row 0
    expect(completedLineIds(board, new Set([1, 6, 11, 16, 21]))).toEqual([5]); // column 0
    expect(completedLineIds(board, new Set([1, 7, 13, 19, 25]))).toEqual([10]); // diagonal
    expect(completedLineIds(board, new Set([5, 9, 13, 17, 21]))).toEqual([11]); // anti-diagonal
    expect(completedLineIds(board, new Set([1, 2, 3, 4]))).toEqual([]);
    expect(completedLineIds(board, new Set(board))).toHaveLength(12);
  });
});
