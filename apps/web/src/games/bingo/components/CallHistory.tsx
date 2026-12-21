import type { BingoCall } from '@bitlobby/contracts/games/bingo';
import { Card } from '../../../shared/components/ui';
import { cn } from '../../../shared/utilities/format';
import type { BingoFeedItem } from '../stores/bingo.store';

export function CallHistory({ calls, feed }: { calls: readonly BingoCall[]; feed: readonly BingoFeedItem[] }) {
  const recent = [...calls].reverse();
  return (
    <Card title={`Called numbers · ${calls.length}/25`}>
      <div className="flex flex-wrap gap-1.5">
        {recent.length === 0 && <p className="text-sm text-muted">No numbers called yet.</p>}
        {recent.map((c, i) => (
          <span
            key={c.sequence}
            title={c.auto ? 'Auto-called after a timeout' : undefined}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold',
              i === 0 ? 'animate-pop bg-amber-400 text-slate-950' : 'bg-surface-2 text-ink/80',
              c.auto && i !== 0 && 'border border-dashed border-amber-400/60',
            )}
          >
            {c.number}
          </span>
        ))}
      </div>
      {feed.length > 0 && (
        <ul className="mt-4 max-h-36 space-y-1 overflow-y-auto border-t border-line pt-3 text-xs">
          {feed.map((f) => (
            <li
              key={f.id}
              className={cn(f.tone === 'good' && 'text-emerald-300', f.tone === 'warn' && 'text-amber-300', f.tone === 'info' && 'text-muted')}
            >
              {f.text}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
