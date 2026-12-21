import { BINGO_CELL_COUNT, BINGO_MAX_NUMBER } from '@bitlobby/contracts/games/bingo';

/** A random permutation of 1..25 (Fisher–Yates), row-major. */
export function generateBoard(random: () => number): number[] {
  const board = Array.from({ length: BINGO_CELL_COUNT }, (_, i) => i + 1);
  for (let i = board.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [board[i], board[j]] = [board[j]!, board[i]!];
  }
  return board;
}

/** A shuffle that is guaranteed to differ from the current layout. */
export function reshuffleBoard(current: readonly number[], random: () => number): number[] {
  for (let attempt = 0; attempt < 5; attempt++) {
    const next = generateBoard(random);
    if (next.some((n, i) => n !== current[i])) return next;
  }
  // Astronomically unlikely; rotate as a deterministic fallback.
  return [...current.slice(1), current[0]!];
}

export function isValidBoard(board: readonly number[]): boolean {
  if (board.length !== BINGO_CELL_COUNT) return false;
  const seen = new Set(board);
  return seen.size === BINGO_CELL_COUNT && board.every((n) => Number.isInteger(n) && n >= 1 && n <= BINGO_MAX_NUMBER);
}
