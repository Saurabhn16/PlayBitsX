import { useCountdown } from '../hooks/use-countdown';
import { cn } from '../utilities/format';

/** Countdown to a server deadline; turns red for the last seconds. */
export function TurnTimer({ deadline, warnAt = 5 }: { deadline: number | null; warnAt?: number }) {
  const left = useCountdown(deadline);
  if (left === null) return null;
  const text = left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : `${left}s`;
  return (
    <span
      role="timer"
      aria-label={`${left} seconds left`}
      data-testid="turn-timer"
      className={cn(
        'rounded-lg px-3 py-1.5 font-mono text-lg font-bold tabular-nums',
        left <= warnAt ? 'bg-rose-500/20 text-rose-200' : 'bg-surface-2 text-ink',
      )}
    >
      {text}
    </span>
  );
}
