import { api } from '../../api';
import { useCurrentUser } from '../../auth/auth.store';
import { useResource } from '../../../shared/hooks/use-resource';
import { useGameModule } from '../game-modules';

/**
 * The signed-in player's record for a game. After a match, pass the session id
 * so it re-reads (the server updates stats in the transaction that ends it).
 */
export function PlayerRecord({ gameId, sessionId }: { gameId: string; sessionId?: string }) {
  const me = useCurrentUser();
  const module = useGameModule(gameId);
  const profile = useResource(() => api.profiles.get(me.username), [me.username, sessionId]);
  const s = profile.data?.stats.find((x) => x.gameId === gameId);
  if (!s) return null;

  const items: [string, string | number][] = [
    ['Played', s.gamesPlayed],
    ['Wins', s.wins],
    ['Win rate', `${s.winRate}%`],
    ['Streak', s.currentWinStreak > 1 ? `🔥 ${s.currentWinStreak}` : s.currentWinStreak],
    ['Best streak', s.bestWinStreak],
    // Games without a meaningful score (chess) show draws instead.
    module?.scoreLabel === null ? ['Draws', s.draws] : [module?.scoreLabel ?? 'Best score', s.bestScore],
  ];
  return (
    <section className="rounded-2xl border border-line bg-surface/80 p-4" data-testid="player-record">
      <p className="text-xs font-semibold uppercase tracking-widest text-muted">Your {module?.displayName ?? gameId} record</p>
      <dl className="mt-3 grid grid-cols-3 gap-3 text-center sm:grid-cols-6">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[11px] uppercase text-muted">{label}</dt>
            <dd className="text-lg font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
