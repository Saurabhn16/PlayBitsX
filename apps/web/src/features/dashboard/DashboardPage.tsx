import { useNavigate } from 'react-router';
import { api } from '../../core/api';
import { useGameModules } from '../../core/game-sessions/game-modules';
import { MatchList } from '../../core/history/pages/HistoryPages';
import { IncomingInvitations } from '../../core/invitations/components/Invitations';
import { QuickMatch } from '../../core/matchmaking/components/QuickMatch';
import { CreateRoomButton, JoinByCode, RoomsOverview } from '../../core/rooms/components/RoomEntry';
import { Badge, Button, Card, PageSpinner } from '../../shared/components/ui';
import { routes } from '../../shared/constants/routes';
import { useResource } from '../../shared/hooks/use-resource';

export function DashboardPage() {
  const navigate = useNavigate();
  const modules = useGameModules();
  const catalog = useResource(() => api.games.catalog(), []);
  const active = useResource(() => api.sessions.active(), []);
  const history = useResource(() => api.history.list(), []);

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        {active.data && (
          <div className="flex items-center gap-4 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4">
            <span className="flex-1 text-sm">
              You have a {modules.get(active.data.gameId)?.displayName ?? active.data.gameId} game in progress.
            </span>
            <Button onClick={() => navigate(routes.play(active.data!.id))}>Resume</Button>
          </div>
        )}

        <IncomingInvitations />

        <section className="space-y-4">
          <h1 className="text-2xl font-bold">Play</h1>
          {catalog.loading && !catalog.data && <PageSpinner />}
          {catalog.data?.map((game) => {
            const module = modules.get(game.id);
            if (!module) return null;
            return (
              <div
                key={game.id}
                className="overflow-hidden rounded-2xl border border-line bg-surface/80"
                style={{ backgroundImage: `linear-gradient(120deg, ${module.accent}22, transparent 55%)` }}
              >
                <div className="flex flex-wrap items-start justify-between gap-5 p-4 sm:gap-6 sm:p-6">
                  <div className="max-w-xl space-y-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-2xl font-black tracking-tight sm:text-3xl">{game.displayName}</h2>
                      <Badge tone="brand">
                        {game.minPlayers}–{game.maxPlayers} players
                      </Badge>
                    </div>
                    <p className="text-sm text-muted">{module.tagline}</p>
                    <ul className="mt-3 space-y-1 text-sm text-ink/80">
                      {module.rules.map((rule) => (
                        <li key={rule}>• {rule}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex w-full flex-col gap-3 sm:w-auto sm:items-end">
                    <QuickMatch game={game} />
                    <CreateRoomButton game={game} />
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        <RoomsOverview />
      </div>

      <div className="space-y-6">
        <JoinByCode />
        <Card title="Recent matches">
          <MatchList matches={(history.data ?? []).slice(0, 5)} />
        </Card>
      </div>
    </div>
  );
}
