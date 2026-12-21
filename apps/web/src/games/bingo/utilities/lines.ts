import { BINGO_LETTERS, BINGO_LINES, type BingoCall } from '@bitlobby/contracts/games/bingo';

/** Pure board helpers used by the Bingo UI (the server stays authoritative). */
export function calledNumbers(calls: readonly BingoCall[]): Set<number> {
  return new Set(calls.map((c) => c.number));
}

export function markedPositions(board: readonly number[], called: ReadonlySet<number>): Set<number> {
  const marked = new Set<number>();
  board.forEach((n, i) => called.has(n) && marked.add(i));
  return marked;
}

export function completedLines(board: readonly number[], called: ReadonlySet<number>): number[] {
  const marked = markedPositions(board, called);
  return BINGO_LINES.flatMap((line, id) => (line.every((p) => marked.has(p)) ? [id] : []));
}

/** Cell positions that belong to at least one completed line. */
export function cellsInLines(lineIds: readonly number[]): Set<number> {
  return new Set(lineIds.flatMap((id) => BINGO_LINES[id] ?? []));
}

/** For each uncalled number, how many lines calling it would complete. */
export function bestCalls(board: readonly number[], called: ReadonlySet<number>): Map<number, number> {
  const marked = markedPositions(board, called);
  const gains = new Map<number, number>();
  for (const line of BINGO_LINES) {
    const open = line.filter((p) => !marked.has(p));
    if (open.length === 1) {
      const n = board[open[0]!]!;
      gains.set(n, (gains.get(n) ?? 0) + 1);
    }
  }
  return gains;
}

/** The B-I-N-G-O letters earned so far, e.g. 3 lines → "BIN". */
export function earnedLetters(lines: number, target: number): string {
  if (target === BINGO_LETTERS.length) return BINGO_LETTERS.slice(0, Math.min(lines, target)).join('');
  return `${Math.min(lines, target)}/${target}`;
}
