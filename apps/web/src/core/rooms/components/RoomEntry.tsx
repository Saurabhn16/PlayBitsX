import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import type { GameCatalogEntry } from '@bitlobby/contracts';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { toast } from '../../../shared/components/toast';
import { Avatar, Badge, Button, Card, EmptyState, Input } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { useResource } from '../../../shared/hooks/use-resource';
import { timeAgo } from '../../../shared/utilities/format';
import { api } from '../../api';
import { useGameModules } from '../../game-sessions/game-modules';

export function CreateRoomButton({ game }: { game: GameCatalogEntry }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      busy={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const room = await api.rooms.create({ gameId: game.id, visibility: 'PRIVATE' });
          navigate(routes.room(room.id));
        } catch (err) {
          toast.error(errorMessage(err));
          setBusy(false);
        }
      }}
    >
      Create room
    </Button>
  );
}

export function JoinByCode() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const room = await api.rooms.joinByCode(code.trim().toUpperCase());
      navigate(routes.room(room.id));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Join with a code">
      <form onSubmit={submit} className="flex gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="ABC123"
          maxLength={6}
          className="font-mono uppercase tracking-widest"
        />
        <Button type="submit" busy={busy} disabled={code.trim().length !== 6}>
          Join
        </Button>
      </form>
    </Card>
  );
}

export function RoomsOverview() {
  const navigate = useNavigate();
  const modules = useGameModules();
  const mine = useResource(() => api.rooms.mine(), []);
  const open = useResource(() => api.rooms.listPublic(), []);

  return (
    <Card title="Rooms" action={<Button size="sm" variant="ghost" onClick={() => { void mine.reload(); void open.reload(); }}>Refresh</Button>}>
      {(mine.data?.length ?? 0) > 0 && (
        <div className="mb-4 space-y-2">
          <p className="text-xs font-semibold text-muted">Your rooms</p>
          {mine.data!.map((r) => (
            <button key={r.id} onClick={() => navigate(routes.room(r.id))} className="flex w-full items-center gap-3 rounded-xl bg-surface-2 p-3 text-left hover:bg-white/10">
              <span className="flex-1 truncate text-sm font-medium">{r.name}</span>
              <Badge tone={r.status === 'IN_GAME' ? 'warn' : 'good'}>{r.status === 'IN_GAME' ? 'Playing' : 'Lobby'}</Badge>
              <span className="text-xs text-muted">
                {r.members.length}/{r.maxPlayers}
              </span>
            </button>
          ))}
        </div>
      )}
      <p className="mb-2 text-xs font-semibold text-muted">Open public rooms</p>
      {open.data?.length === 0 && <EmptyState>No public rooms right now — create one!</EmptyState>}
      <div className="space-y-2">
        {open.data?.map((r) => (
          <div key={r.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
            <Avatar user={r.host} size={28} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{r.name}</p>
              <p className="text-xs text-muted">
                {modules.get(r.gameId)?.displayName ?? r.gameId} · {r.playerCount}/{r.maxPlayers} · {timeAgo(r.createdAt)}
              </p>
            </div>
            <Button
              size="sm"
              onClick={async () => {
                try {
                  await api.rooms.join(r.id);
                  navigate(routes.room(r.id));
                } catch (err) {
                  toast.error(errorMessage(err));
                  void open.reload();
                }
              }}
            >
              Join
            </Button>
          </div>
        ))}
      </div>
    </Card>
  );
}
