import { describe, expect, it } from 'vitest';
import { bestCalls, calledNumbers, cellsInLines, completedLines, earnedLetters, markedPositions } from '../utilities/lines';

const board = Array.from({ length: 25 }, (_, i) => i + 1); // row-major 1..25

describe('bingo board utilities', () => {
  it('marks positions of called numbers', () => {
    expect([...markedPositions(board, new Set([1, 13, 25]))].sort((a, b) => a - b)).toEqual([0, 12, 24]);
  });

  it('detects rows, columns and both diagonals', () => {
    expect(completedLines(board, new Set([1, 2, 3, 4, 5]))).toEqual([0]);
    expect(completedLines(board, new Set([1, 6, 11, 16, 21]))).toEqual([5]);
    expect(completedLines(board, new Set([1, 7, 13, 19, 25]))).toEqual([10]);
    expect(completedLines(board, new Set([5, 9, 13, 17, 21]))).toEqual([11]);
    expect(completedLines(board, new Set(board))).toHaveLength(12);
  });

  it('finds numbers that complete a line, counting overlaps', () => {
    // Row 0 missing 1, column 0 missing 1 → calling 1 completes two lines.
    const called = new Set([2, 3, 4, 5, 6, 11, 16, 21]);
    expect(bestCalls(board, called).get(1)).toBe(2);
  });

  it('collects cells of completed lines', () => {
    expect([...cellsInLines([0])]).toEqual([0, 1, 2, 3, 4]);
  });

  it('spells earned letters for the classic target', () => {
    expect(earnedLetters(0, 5)).toBe('');
    expect(earnedLetters(3, 5)).toBe('BIN');
    expect(earnedLetters(7, 5)).toBe('BINGO');
    expect(earnedLetters(2, 3)).toBe('2/3');
  });

  it('builds the called set from calls', () => {
    expect(calledNumbers([{ sequence: 1, number: 7, calledBy: 'a', auto: false }]).has(7)).toBe(true);
  });
});
