import { Suspense } from 'react';
import { Link, useParams } from 'react-router';
import type { GameOutcomeDto, HistoryEntryDto } from '@bitlobby/contracts';
import { Avatar, Badge, Card, EmptyState, PageSpinner } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { useResource } from '../../../shared/hooks/use-resource';
import { formatDuration, ordinal, timeAgo } from '../../../shared/utilities/format';
import { api } from '../../api';
import { useGameModule, useGameModules } from '../../game-sessions/game-modules';

const outcomeTone: Record<GameOutcomeDto, 'good' | 'bad' | 'neutral' | 'warn'> = {
  WIN: 'good',
  LOSS: 'neutral',
  DRAW: 'warn',
  FORFEIT: 'bad',
};

export function MatchList({ matches }: { matches: HistoryEntryDto[] }) {
  const modules = useGameModules();
  if (matches.length === 0) return <EmptyState>No finished matches yet.</EmptyState>;
  return (
    <div className="space-y-2">
      {matches.map((m) => (
        <Link key={m.sessionId} to={routes.match(m.sessionId)} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:bg-white/5">
          <Badge tone={outcomeTone[m.outcome]}>{m.outcome}</Badge>
          <span className="flex-1 text-sm">
            {modules.get(m.gameId)?.displayName ?? m.gameId} · {ordinal(m.placement)} of {m.playerCount}
          </span>
          <span className="text-xs text-muted">
            {formatDuration(m.durationMs)} · {timeAgo(m.endedAt)}
          </span>
        </Link>
      ))}
    </div>
  );
}

export function HistoryPage() {
  const history = useResource(() => api.history.list(), []);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Match history</h1>
      <Card>{history.loading && !history.data ? <PageSpinner /> : <MatchList matches={history.data ?? []} />}</Card>
    </div>
  );
}

export function MatchDetailPage() {
  const { sessionId = '' } = useParams();
  const detail = useResource(() => api.history.detail(sessionId), [sessionId]);
  const module = useGameModule(detail.data?.gameId);

  if (detail.loading && !detail.data) return <PageSpinner />;
  if (!detail.data) return <Card>{detail.error?.message ?? 'Match not found'}</Card>;
  const d = detail.data;
  const HistoryView = module?.HistoryView;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: module?.accent }}>
          {module?.displayName ?? d.gameId}
        </p>
        <h1 className="text-2xl font-bold">Match results</h1>
        <p className="text-sm text-muted">
          {new Date(d.endedAt).toLocaleString()} · {formatDuration(d.durationMs)} · {d.endReason.replaceAll('_', ' ').toLowerCase()}
        </p>
      </div>
      <Card title="Standings">
        <div className="space-y-2">
          {d.standings.map((s) => (
            <div key={s.user.id} className="flex items-center gap-3 rounded-xl bg-surface-2 p-3">
              <span className="w-10 font-mono text-lg">{ordinal(s.placement)}</span>
              <Avatar user={s.user} />
              <Link to={routes.profile(s.user.username)} className="flex-1 font-medium hover:underline">
                {s.user.displayName}
              </Link>
              <span className="text-sm text-muted">score {s.score}</span>
              <Badge tone={outcomeTone[s.outcome]}>{s.outcome}</Badge>
            </div>
          ))}
        </div>
      </Card>
      {HistoryView && (
        // Game history views may be loaded on demand.
        <Suspense fallback={<PageSpinner />}>
          <HistoryView detail={d} />
        </Suspense>
      )}
    </div>
  );
}
