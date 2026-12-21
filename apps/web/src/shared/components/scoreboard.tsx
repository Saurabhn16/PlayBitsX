import type { ReactNode } from 'react';
import type { UserSummary } from '@bitlobby/contracts';
import { cn } from '../utilities/format';
import { Avatar, Badge, Card } from './ui';

/** One player's row; the game supplies its own metric cells. */
export interface ScoreboardEntry {
  id: string;
  user: UserSummary;
  isMe: boolean;
  connected: boolean;
  forfeited: boolean;
  /** 1-based; tied players share it. Null when unranked (forfeited). */
  position: number | null;
  winner?: boolean;
  /** It is this player's turn. */
  turn?: boolean;
  /** Short label for the turn badge, e.g. "Calling" or "Rolling". */
  turnLabel?: string;
  /** Under the name: the game's main progress display. */
  metric: ReactNode;
  /** Small line under the metric. */
  detail?: ReactNode;
  /** Right column under the badges, e.g. "3/5". */
  score?: ReactNode;
  /** Extra game badges, e.g. "Calls first". */
  badges?: ReactNode;
}

/**
 * Positions for a live scoreboard: higher score first, forfeits last and
 * unranked, ties share a position; `tiebreak` only orders tied rows.
 */
export function rankPositions<T>(
  items: readonly T[],
  score: (item: T) => number,
  forfeited: (item: T) => boolean,
  tiebreak: (a: T, b: T) => number = () => 0,
): { item: T; position: number | null }[] {
  const value = (item: T) => (forfeited(item) ? -Infinity : score(item));
  const sorted = [...items].sort((a, b) => value(b) - value(a) || tiebreak(a, b));
  return sorted.map((item) => ({
    item,
    position: forfeited(item) ? null : 1 + sorted.filter((o) => value(o) > value(item)).length,
  }));
}

const offline = (e: ScoreboardEntry, finished: boolean) => !e.connected && !e.forfeited && !finished;

/** Live scoreboard card (desktop rail). */
export function Scoreboard({ entries, live, finished, footer }: { entries: ScoreboardEntry[]; live: boolean; finished: boolean; footer?: ReactNode }) {
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          Scoreboard
          {live && (
            <span className="flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold tracking-widest text-rose-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" /> LIVE
            </span>
          )}
        </span>
      }
    >
      <ol className="space-y-2" data-testid="scoreboard">
        {entries.map((e) => (
          <li
            key={e.id}
            data-player={e.id}
            className={cn(
              'flex items-center gap-3 rounded-xl border p-2.5 transition',
              e.turn ? 'border-indigo-400/70 bg-indigo-500/10' : e.winner ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-transparent bg-surface-2',
              e.forfeited && 'opacity-50',
            )}
          >
            <span className={cn('w-5 text-center font-mono text-sm font-bold', e.position === 1 ? 'text-amber-300' : 'text-muted')}>{e.position ?? '–'}</span>
            <span className="relative">
              <Avatar user={e.user} size={34} />
              {offline(e, finished) && <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-surface bg-rose-500" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {e.user.displayName} {e.isMe && <span className="text-muted">(you)</span>}
              </p>
              {e.metric}
              {e.detail && <p className="truncate text-[11px] text-muted">{e.detail}</p>}
            </div>
            <div className="flex flex-col items-end gap-1">
              {e.winner && <Badge tone="good">Winner</Badge>}
              {e.forfeited && <Badge tone="bad">Forfeited</Badge>}
              {offline(e, finished) && <Badge tone="warn">Offline</Badge>}
              {e.turn && <Badge tone="brand">{e.turnLabel ?? 'Turn'}</Badge>}
              {e.badges}
              {e.score !== undefined && <span className="text-xs tabular-nums text-muted">{e.score}</span>}
            </div>
          </li>
        ))}
      </ol>
      {footer && <div className="mt-3 flex justify-between border-t border-line pt-3 text-xs text-muted">{footer}</div>}
    </Card>
  );
}

/** Compact scoreboard for phones: one chip per player, scrolling sideways inside itself. */
export function ScoreboardStrip({ entries, finished }: { entries: ScoreboardEntry[]; finished: boolean }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" data-testid="scoreboard-strip">
      {entries.map((e) => (
        <div
          key={e.id}
          data-player={e.id}
          className={cn(
            'flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5',
            e.turn ? 'border-indigo-400/80 bg-indigo-500/15' : e.winner ? 'border-emerald-400/60 bg-emerald-500/10' : 'border-line bg-surface-2',
            e.forfeited && 'opacity-50',
          )}
        >
          <span className="font-mono text-xs text-muted">{e.position ?? '–'}</span>
          <span className="relative">
            <Avatar user={e.user} size={26} />
            {offline(e, finished) && <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-rose-500" title="Offline" />}
          </span>
          <div className="leading-tight">
            <p className="max-w-24 truncate text-xs font-medium">{e.isMe ? 'You' : e.user.displayName}</p>
            {e.metric}
          </div>
        </div>
      ))}
    </div>
  );
}
