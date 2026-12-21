import type { ReactNode } from 'react';
import type { UserSummary } from '@bitlobby/contracts';
import { cn, ordinal } from '../utilities/format';
import { Avatar, Button } from './ui';

export interface ResultRow {
  id: string;
  user: UserSummary;
  /** 1-based; tied players share it. Null when unranked (forfeited). */
  place: number | null;
  /** e.g. "5 lines" or "forfeit". */
  note: string;
}

/**
 * End-of-game banner every game shows above its board: the viewer's outcome,
 * a short summary, the rankings and the rematch / back-to-room actions.
 */
export function ResultBanner({
  meId,
  winnerIds,
  subtitle,
  summary,
  rows,
  rematch,
  backToRoom,
  title,
}: {
  /** Overrides the heading, e.g. "Draw" or "Game aborted". */
  title?: ReactNode;
  meId: string;
  winnerIds: readonly string[];
  subtitle: ReactNode;
  /** One line such as "Lasted 3:12 · 24 moves". */
  summary: ReactNode;
  rows: ResultRow[];
  rematch: ReactNode;
  backToRoom(): void;
}) {
  const iWon = winnerIds.includes(meId);
  return (
    <div
      className={cn(
        'rounded-2xl border p-4 animate-pop sm:p-5',
        iWon ? 'border-amber-300/60 bg-gradient-to-r from-amber-500/20 to-orange-500/10' : 'border-line bg-surface/80',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xl font-black sm:text-2xl">{title ?? (iWon ? (winnerIds.length > 1 ? '🤝 Shared victory!' : '🏆 You won!') : 'Better luck next time')}</p>
          <p className="text-sm text-muted">{subtitle}</p>
          <p className="mt-1 text-xs text-muted" data-testid="match-summary">
            {summary}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rematch}
          <Button variant="secondary" onClick={backToRoom}>
            Back to room
          </Button>
        </div>
      </div>
      <ol className="mt-4 flex flex-wrap gap-3">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
            <span className="font-mono text-muted">{r.place === null ? '–' : ordinal(r.place)}</span>
            <Avatar user={r.user} size={24} />
            {r.user.displayName}
            <span className="text-xs text-muted">{r.note}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** m:ss between two epoch-ms times, or null when either is missing. */
export function matchDuration(from: number | null, to: number | null): string | null {
  if (!from || !to) return null;
  const seconds = Math.max(0, Math.round((to - from) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
