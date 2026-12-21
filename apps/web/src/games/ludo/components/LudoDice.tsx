import { cn } from '../../../shared/utilities/format';

const PIPS: Record<number, Array<[number, number]>> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

/** A die face. `rollKey` changes on every roll so the tumble plays again. */
export function LudoDice({ value, rollKey, colour, dim }: { value: number | null; rollKey: number; colour: string; dim?: boolean }) {
  return (
    <svg
      key={rollKey}
      viewBox="0 0 30 30"
      className={cn('h-14 w-14 shrink-0', value !== null && 'animate-tumble', dim && 'opacity-50')}
      role="img"
      aria-label={value === null ? 'Die' : `Rolled ${value}`}
      data-testid="ludo-die"
      data-value={value ?? undefined}
    >
      <rect x={1} y={1} width={28} height={28} rx={6} fill="#f8fafc" stroke={colour} strokeWidth={2} />
      {(PIPS[value ?? 0] ?? []).map(([r, c]) => (
        <circle key={`${r}${c}`} cx={7.5 + c * 7.5} cy={7.5 + r * 7.5} r={2.6} fill="#0b1020" />
      ))}
    </svg>
  );
}
