import { memo } from 'react';
import { BINGO_BOARD_SIZE, BINGO_LETTERS } from '@bitlobby/contracts/games/bingo';
import { cn } from '../../../shared/utilities/format';
import { cellsInLines, markedPositions } from '../utilities/lines';

export interface BingoBoardProps {
  board: readonly number[];
  called: ReadonlySet<number>;
  completedLineIds: readonly number[];
  winningLines: number;
  /** Enables picking an uncalled number. */
  selectable?: boolean;
  onSelect?(n: number): void;
  lastCalled?: number | null;
  /** Numbers that would complete a line, mapped to how many. */
  hints?: ReadonlyMap<number, number>;
  size?: 'lg' | 'sm';
}

export const BingoBoard = memo(function BingoBoard({
  board,
  called,
  completedLineIds,
  winningLines,
  selectable = false,
  onSelect,
  lastCalled,
  hints,
  size = 'lg',
}: BingoBoardProps) {
  const marked = markedPositions(board, called);
  const inLine = cellsInLines(completedLineIds);
  const small = size === 'sm';

  return (
    <div className={cn('select-none', small ? 'w-full max-w-[200px]' : 'w-full max-w-[440px]')}>
      {winningLines === BINGO_LETTERS.length && (
        <div className={cn('mb-2 grid grid-cols-5', small ? 'gap-1' : 'gap-1.5 sm:gap-2')}>
          {BINGO_LETTERS.map((letter, i) => (
            <span
              key={letter}
              className={cn(
                'text-center font-black transition',
                small ? 'text-sm' : 'text-2xl sm:text-3xl',
                i < completedLineIds.length ? 'text-amber-300 drop-shadow-[0_0_10px_rgba(252,211,77,0.6)]' : 'text-white/15',
              )}
            >
              {letter}
            </span>
          ))}
        </div>
      )}
      <div
        role="grid"
        aria-label="Bingo board"
        className={cn('grid', small ? 'gap-1' : 'gap-1.5 sm:gap-2')}
        style={{ gridTemplateColumns: `repeat(${BINGO_BOARD_SIZE}, minmax(0, 1fr))` }}
      >
        {board.map((n, i) => (
          <Cell
            key={i}
            number={n}
            marked={marked.has(i)}
            inLine={inLine.has(i)}
            selectable={selectable && !called.has(n)}
            isLast={lastCalled === n}
            hint={hints?.get(n) ?? 0}
            small={small}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
});

interface CellProps {
  number: number;
  marked: boolean;
  inLine: boolean;
  selectable: boolean;
  isLast: boolean;
  hint: number;
  small: boolean;
  onSelect?(n: number): void;
}

function Cell({ number, marked, inLine, selectable, isLast, hint, small, onSelect }: CellProps) {
  return (
    <button
      role="gridcell"
      type="button"
      aria-label={`${number}${marked ? ', marked' : ''}`}
      aria-pressed={marked}
      disabled={!selectable}
      onClick={() => onSelect?.(number)}
      className={cn(
        'relative flex aspect-square items-center justify-center border font-bold transition',
        small ? 'rounded-md text-xs' : 'rounded-lg text-lg sm:rounded-xl sm:text-2xl',
        inLine
          ? 'border-amber-300/70 bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-orange-900/30'
          : marked
            ? 'border-indigo-300/60 bg-gradient-to-br from-indigo-500 to-violet-600 text-white'
            : 'border-line bg-surface-2 text-ink/90',
        selectable && 'cursor-pointer hover:-translate-y-0.5 hover:border-indigo-300 hover:bg-indigo-500/20',
        !selectable && !marked && 'cursor-default',
        isLast && 'animate-pop ring-4 ring-amber-300/70',
        hint > 0 && selectable && 'border-emerald-400/70',
      )}
    >
      {number}
      {hint > 0 && selectable && !small && (
        <span className="absolute right-1 top-1 rounded-full bg-emerald-400 px-1 text-[10px] font-bold leading-4 text-slate-950">
          +{hint}
        </span>
      )}
    </button>
  );
}
