import { useEffect, useRef, useState } from 'react';
import { playSound } from '../../../shared/audio/sounds';
import { serverNow } from '../../../shared/utilities/server-time';
import { cn } from '../../../shared/utilities/format';
import { formatClock } from '../utilities/chess';

/** A side's clock: counts down from server time while it is that side's move. */
export function ChessClock({ ms, running, since, tick }: { ms: number; running: boolean; since: number; tick?: boolean }) {
  const [now, setNow] = useState(serverNow);
  const lastSecond = useRef<number | null>(null);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(timer);
  }, [running]);
  // `since` can lie ahead during the first-move grace: never show more than the clock holds.
  const left = running ? Math.max(0, Math.min(ms, ms - (now - since))) : ms;
  const low = left < 10_000;
  useEffect(() => {
    const second = Math.ceil(left / 1000);
    if (tick && running && low && left > 0 && second !== lastSecond.current) playSound('tick');
    lastSecond.current = second;
  }, [left, low, running, tick]);
  return (
    <span
      className={cn(
        'rounded-lg px-3 py-1.5 font-mono text-lg font-bold tabular-nums',
        running ? (low ? 'bg-rose-500 text-white' : 'bg-ink text-surface') : 'bg-surface-2 text-muted',
      )}
      data-testid="chess-clock"
      aria-label={`${formatClock(left)} left`}
    >
      {formatClock(left)}
    </span>
  );
}
