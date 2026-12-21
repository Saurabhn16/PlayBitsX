import { useNavigate } from 'react-router';
import { api } from '../../core/api';
import { useGameModules } from '../../core/game-sessions/game-modules';
import { MatchList } from '../../core/history/pages/HistoryPages';
import { IncomingInvitations } from '../../core/invitations/components/Invitations';
import { JoinByCode, RoomsOverview } from '../../core/rooms/components/RoomEntry';
import { Button, Card } from '../../shared/components/ui';
import { routes } from '../../shared/constants/routes';
import { useResource } from '../../shared/hooks/use-resource';
import { GameCatalog } from './GameCatalog';

export function DashboardPage() {
  const navigate = useNavigate();
  const modules = useGameModules();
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

        <GameCatalog />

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
