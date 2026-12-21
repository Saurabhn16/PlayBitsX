import { useParams } from 'react-router';
import { api } from '../../core/api';
import { useGameModules } from '../../core/game-sessions/game-modules';
import { MatchList } from '../../core/history/pages/HistoryPages';
import { Avatar, Card, EmptyState, PageSpinner } from '../../shared/components/ui';
import { useResource } from '../../shared/hooks/use-resource';

export function ProfilePage() {
  const { username = '' } = useParams();
  const modules = useGameModules();
  const profile = useResource(() => api.profiles.get(username), [username]);

  if (profile.loading && !profile.data) return <PageSpinner />;
  if (!profile.data) return <Card>{profile.error?.message ?? 'Player not found'}</Card>;
  const p = profile.data;

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center gap-5">
          <Avatar user={p.user} size={72} presence={p.presence} />
          <div>
            <h1 className="text-2xl font-bold">{p.user.displayName}</h1>
            <p className="text-sm text-muted">
              @{p.user.username} · member since {new Date(p.memberSince).toLocaleDateString()}
            </p>
            {p.bio && <p className="mt-2 text-sm">{p.bio}</p>}
          </div>
        </div>
      </Card>
      <Card title="Stats">
        {p.stats.length === 0 && <EmptyState>No games played yet.</EmptyState>}
        <div className="grid gap-4 sm:grid-cols-2">
          {p.stats.map((s) => (
            <div key={s.gameId} className="rounded-xl bg-surface-2 p-4">
              <p className="font-semibold">{modules.get(s.gameId)?.displayName ?? s.gameId}</p>
              <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
                {[
                  ['Played', s.gamesPlayed],
                  ['Wins', s.wins],
                  ['Win rate', `${s.winRate}%`],
                  ['Losses', s.losses],
                  ['Streak', s.currentWinStreak],
                  ['Best', s.bestWinStreak],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[11px] uppercase text-muted">{label}</dt>
                    <dd className="text-lg font-bold">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </Card>
      {p.recentMatches.length > 0 && (
        <Card title="Recent matches">
          <MatchList matches={p.recentMatches} />
        </Card>
      )}
    </div>
  );
}
