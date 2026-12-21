import type { SessionDto } from '@bitlobby/contracts';
import type { BingoPublicState } from '@bitlobby/contracts/games/bingo';
import { Avatar, Badge, Card } from '../../../shared/components/ui';
import { cn } from '../../../shared/utilities/format';
import { earnedLetters } from '../utilities/lines';

/** Compact, horizontally scrolling player row for narrow screens. */
export function PlayerStrip({ state, session, meId }: { state: BingoPublicState; session: SessionDto; meId: string }) {
  const users = new Map(session.players.map((p) => [p.user.id, p.user]));
  const players = [...state.players].sort((a, b) => a.seat - b.seat);
  return (
    <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
      {players.map((p) => {
        const user = users.get(p.id);
        if (!user) return null;
        const isTurn = state.phase === 'PLAYING' && state.currentPlayerId === p.id;
        const won = state.winnerIds.includes(p.id);
        return (
          <div
            key={p.id}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5',
              isTurn ? 'border-indigo-400/80 bg-indigo-500/15' : won ? 'border-emerald-400/60 bg-emerald-500/10' : 'border-line bg-surface-2',
              p.status === 'FORFEITED' && 'opacity-50',
            )}
          >
            <Avatar user={user} size={26} />
            <div className="leading-tight">
              <p className="max-w-24 truncate text-xs font-medium">{p.id === meId ? 'You' : user.displayName}</p>
              <p className="font-mono text-[11px] tracking-widest text-amber-300">
                {earnedLetters(p.completedLines, state.config.winningLines) || <span className="text-muted">{p.completedLines}/{state.config.winningLines}</span>}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function PlayerPanel({ state, session, meId }: { state: BingoPublicState; session: SessionDto; meId: string }) {
  const users = new Map(session.players.map((p) => [p.user.id, p.user]));
  const players = [...state.players].sort((a, b) => a.seat - b.seat);

  return (
    <Card title="Players">
      <ul className="space-y-2">
        {players.map((p) => {
          const user = users.get(p.id);
          if (!user) return null;
          const isTurn = state.phase === 'PLAYING' && state.currentPlayerId === p.id;
          const won = state.winnerIds.includes(p.id);
          return (
            <li
              key={p.id}
              className={cn(
                'flex items-center gap-3 rounded-xl border p-2.5 transition',
                isTurn ? 'border-indigo-400/70 bg-indigo-500/10' : 'border-transparent bg-surface-2',
                p.status === 'FORFEITED' && 'opacity-50',
              )}
            >
              <Avatar user={user} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {user.displayName} {p.id === meId && <span className="text-muted">(you)</span>}
                </p>
                <p className="font-mono text-xs tracking-widest text-amber-300">
                  {earnedLetters(p.completedLines, state.config.winningLines) || <span className="text-muted">—</span>}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                {won && <Badge tone="good">Winner</Badge>}
                {p.status === 'FORFEITED' && <Badge tone="bad">Forfeited</Badge>}
                {isTurn && <Badge tone="brand">Calling</Badge>}
                {p.id === state.hostId && state.phase === 'SETUP' && <Badge>Host</Badge>}
                <span className="text-xs text-muted">
                  {p.completedLines}/{state.config.winningLines}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
