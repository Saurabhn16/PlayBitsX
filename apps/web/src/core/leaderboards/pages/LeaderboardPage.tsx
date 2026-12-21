import { Link, useNavigate, useParams } from 'react-router';
import { Avatar, Card, EmptyState, PageSpinner } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { useResource } from '../../../shared/hooks/use-resource';
import { cn } from '../../../shared/utilities/format';
import { api } from '../../api';

export function LeaderboardPage() {
  const params = useParams();
  const navigate = useNavigate();
  const catalog = useResource(() => api.games.catalog(), []);
  const gameId = params.gameId ?? catalog.data?.[0]?.id;
  const board = useResource(() => (gameId ? api.leaderboards.get(gameId) : Promise.resolve(null)), [gameId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Leaderboards</h1>
        <div className="flex flex-wrap gap-2">
          {catalog.data?.map((g) => (
            <button
              key={g.id}
              onClick={() => navigate(routes.leaderboard(g.id))}
              className={cn('rounded-lg px-3 py-1.5 text-sm', g.id === gameId ? 'bg-brand text-white' : 'bg-surface-2 text-muted')}
            >
              {g.displayName}
            </button>
          ))}
        </div>
      </div>
      <Card>
        {board.loading && !board.data ? (
          <PageSpinner />
        ) : !board.data || board.data.entries.length === 0 ? (
          <EmptyState>No finished games yet. Be the first on the board!</EmptyState>
        ) : (
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[320px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="py-2 pr-2">#</th>
                <th className="py-2">Player</th>
                <th className="py-2 text-right">Wins</th>
                <th className="hidden py-2 text-right sm:table-cell">Played</th>
                <th className="py-2 text-right">Win rate</th>
                <th className="hidden py-2 text-right sm:table-cell">Best streak</th>
              </tr>
            </thead>
            <tbody>
              {board.data.entries.map((e) => (
                <tr key={e.user.id} className="border-t border-line/60">
                  <td className={cn('py-2.5 pr-2 font-mono', e.rank <= 3 && 'text-amber-300')}>{e.rank}</td>
                  <td className="py-2.5">
                    <Link to={routes.profile(e.user.username)} className="flex items-center gap-2 hover:underline">
                      <Avatar user={e.user} size={24} /> {e.user.displayName}
                    </Link>
                  </td>
                  <td className="py-2.5 text-right font-semibold">{e.wins}</td>
                  <td className="hidden py-2.5 text-right sm:table-cell">{e.gamesPlayed}</td>
                  <td className="py-2.5 text-right">{e.winRate}%</td>
                  <td className="hidden py-2.5 text-right sm:table-cell">{e.bestWinStreak}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </Card>
    </div>
  );
}
