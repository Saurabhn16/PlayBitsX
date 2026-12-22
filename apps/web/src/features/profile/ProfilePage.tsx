import { Link, useParams } from 'react-router';
import { api } from '../../core/api';
import { useCurrentUser } from '../../core/auth/auth.store';
import { CallFriendButtons } from '../../core/calls/components/CallFriendButtons';
import { useFriendsStore } from '../../core/friends/friends.store';
import { useGameModules } from '../../core/game-sessions/game-modules';
import { MatchList } from '../../core/history/pages/HistoryPages';
import { Avatar, Button, Card, EmptyState, PageSpinner } from '../../shared/components/ui';
import { routes } from '../../shared/constants/routes';
import { useResource } from '../../shared/hooks/use-resource';
import { blockPlayer, unblockPlayer } from './BlockedPlayers';

export function ProfilePage() {
  const { username = '' } = useParams();
  const modules = useGameModules();
  const profile = useResource(() => api.profiles.get(username), [username]);
  const me = useCurrentUser();
  const friends = useFriendsStore((s) => s.friends);
  const blocks = useResource(() => api.blocks.list(), []);

  if (profile.loading && !profile.data) return <PageSpinner />;
  if (!profile.data) return <Card>{profile.error?.message ?? 'Player not found'}</Card>;
  const p = profile.data;
  const isFriend = friends.some((f) => f.user.id === p.user.id);
  const isBlocked = blocks.data?.some((u) => u.id === p.user.id) ?? false;

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-center gap-5">
          <Avatar user={p.user} size={72} presence={p.presence} />
          <div>
            <h1 className="text-2xl font-bold">{p.user.displayName}</h1>
            <p className="text-sm text-muted">
              @{p.user.username} · member since {new Date(p.memberSince).toLocaleDateString()}
            </p>
            {p.bio && <p className="mt-2 text-sm">{p.bio}</p>}
          </div>
          {p.user.id !== me.id && blocks.data && (
            <div className="ml-auto flex items-center gap-1">
              {isFriend && <CallFriendButtons user={p.user} />}
              <Button
                size="sm"
                variant="ghost"
                className="min-h-10"
                onClick={async () => (await (isBlocked ? unblockPlayer : blockPlayer)(p.user)) && void blocks.reload()}
              >
                {isBlocked ? 'Unblock' : 'Block'}
              </Button>
            </div>
          )}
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
                  ['Best streak', s.bestWinStreak],
                  modules.get(s.gameId)?.scoreLabel === null ? ['Draws', s.draws] : [modules.get(s.gameId)?.scoreLabel ?? 'Best score', s.bestScore],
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
      {p.headToHead && (
        <Card title={`You vs ${p.user.displayName}`}>
          {p.headToHead.matches === 0 ? (
            <EmptyState>You haven't finished a match together yet.</EmptyState>
          ) : (
            <dl className="grid grid-cols-3 gap-3 text-center" data-testid="head-to-head">
              {[
                ['Matches', p.headToHead.matches],
                ['Your wins', p.headToHead.viewerWins],
                [`${p.user.displayName}'s wins`, p.headToHead.theirWins],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-surface-2 p-3">
                  <dt className="truncate text-[11px] uppercase text-muted">{label}</dt>
                  <dd className="text-2xl font-bold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      )}
      {p.favouriteOpponent && (
        <Card title="Favourite opponent">
          <Link
            to={routes.profile(p.favouriteOpponent.user.username)}
            className="flex items-center gap-3 rounded-xl bg-surface-2 p-3 hover:bg-white/5"
            data-testid="favourite-opponent"
          >
            <Avatar user={p.favouriteOpponent.user} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{p.favouriteOpponent.user.displayName}</span>
              <span className="block text-xs text-muted">{p.favouriteOpponent.matches} matches together</span>
            </span>
          </Link>
        </Card>
      )}
      {p.recentMatches.length > 0 && (
        <Card title="Recent matches">
          <MatchList matches={p.recentMatches} />
        </Card>
      )}
    </div>
  );
}
