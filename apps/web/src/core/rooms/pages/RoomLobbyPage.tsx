import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { RoomDto } from '@bitlobby/contracts';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { toast } from '../../../shared/components/toast';
import { Avatar, Badge, Button, Card, PageSpinner } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { cn } from '../../../shared/utilities/format';
import { api } from '../../api';
import { useCurrentUser } from '../../auth/auth.store';
import { ChatPanel } from '../../chat/components/ChatPanel';
import { useGameModule } from '../../game-sessions/game-modules';
import { InviteFriends } from '../../invitations/components/Invitations';
import { useRoomChannel } from '../use-room-channel';
import { useCallRoom } from '../../calls/use-call-room';

export function RoomLobbyPage() {
  const { roomId = '' } = useParams();
  const me = useCurrentUser();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const { room, setRoom } = useRoomChannel(roomId, (err) => setError(err.message));
  const module = useGameModule(room?.gameId);
  const isMember = Boolean(room?.members.some((m) => m.user.id === me.id));
  useCallRoom(isMember && room?.status !== 'CLOSED' ? roomId : undefined);
  const [busy, setBusy] = useState<string | null>(null);

  // `session:started` takes players into a new game, but a socket that is still
  // connecting at that moment misses it. So whenever this room is in a game that
  // I'm still playing (not forfeited), the lobby sends me there.
  const activeSessionId = room?.status === 'IN_GAME' && isMember ? room.activeSessionId : null;
  useEffect(() => {
    if (!activeSessionId) return;
    let live = true;
    api.sessions.get(activeSessionId).then(
      (session) => {
        const mine = session.players.find((p) => p.user.id === me.id);
        if (live && session.status === 'ACTIVE' && mine?.status === 'ACTIVE') navigate(routes.play(activeSessionId), { replace: true });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [activeSessionId, me.id, navigate]);

  // Settings show the host's change at once, until the latest save comes back.
  const [configDraft, setConfigDraft] = useState<{ value: Record<string, unknown>; seq: number } | null>(null);
  const draftSeq = useRef(0);

  async function run(key: string, action: () => Promise<RoomDto | unknown>) {
    setBusy(key);
    try {
      const result = await action();
      if (result && typeof result === 'object' && 'members' in result) setRoom(result as RoomDto);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (error) {
    return (
      <Card>
        <p className="text-sm text-rose-300">{error}</p>
        <Link to={routes.home} className="mt-3 inline-block text-sm text-indigo-300 hover:underline">
          Back to dashboard
        </Link>
      </Card>
    );
  }
  if (!room) return <PageSpinner />;

  const self = room.members.find((m) => m.user.id === me.id);
  const isHost = room.hostId === me.id;
  const inLobby = room.status === 'LOBBY';
  const others = room.members.filter((m) => !m.isHost);
  const canStart = isHost && inLobby && room.members.length >= room.minPlayers && others.every((m) => m.isReady);
  const ConfigFields = module?.ConfigFields;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: module?.accent }}>
                {module?.displayName ?? room.gameId}
              </p>
              <h1 className="mt-1 text-2xl font-bold">{room.name}</h1>
              <p className="mt-1 text-sm text-muted">
                Room code{' '}
                <button
                  className="rounded bg-surface-2 px-2 py-0.5 font-mono text-ink hover:bg-white/10"
                  onClick={() => navigator.clipboard?.writeText(room.code).then(() => toast.success('Code copied'))}
                >
                  {room.code}
                </button>{' '}
                · {room.visibility === 'PUBLIC' ? 'Public' : 'Private'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {room.activeSessionId && (
                <Button onClick={() => navigate(routes.play(room.activeSessionId!))}>Return to game</Button>
              )}
              <Button
                variant="secondary"
                busy={busy === 'leave'}
                onClick={() => run('leave', () => api.rooms.leave(room.id).then(() => navigate(routes.home)))}
              >
                Leave room
              </Button>
            </div>
          </div>
        </Card>

        <Card title={`Players ${room.members.length}/${room.maxPlayers}`}>
          <div className="grid gap-3 sm:grid-cols-2">
            {room.members.map((m) => (
              <div key={m.user.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-3">
                <Avatar user={m.user} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {m.user.displayName} {m.user.id === me.id && <span className="text-muted">(you)</span>}
                  </p>
                  <div className="mt-1 flex gap-1">
                    {m.isHost ? <Badge tone="brand">Host</Badge> : <Badge tone={m.isReady ? 'good' : 'neutral'}>{m.isReady ? 'Ready' : 'Not ready'}</Badge>}
                  </div>
                </div>
                {isHost && !m.isHost && inLobby && (
                  <Button size="sm" variant="ghost" onClick={() => run(`kick-${m.user.id}`, () => api.rooms.kick(room.id, m.user.id))}>
                    Kick
                  </Button>
                )}
              </div>
            ))}
            {Array.from({ length: room.maxPlayers - room.members.length }, (_, i) => (
              <div key={`empty-${i}`} className="flex items-center justify-center rounded-xl border border-dashed border-line p-3 text-sm text-muted">
                Open seat
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {!isHost && self && inLobby && (
              <Button
                variant={self.isReady ? 'secondary' : 'primary'}
                busy={busy === 'ready'}
                onClick={() => run('ready', () => api.rooms.ready(room.id, !self.isReady))}
              >
                {self.isReady ? 'Not ready' : "I'm ready"}
              </Button>
            )}
            {isHost && inLobby && (
              <Button size="lg" disabled={!canStart} busy={busy === 'start'} onClick={() => run('start', () => api.rooms.start(room.id))}>
                Start game
              </Button>
            )}
            {isHost && inLobby && !canStart && (
              <span className="text-sm text-muted">
                {room.members.length < room.minPlayers
                  ? `Waiting for at least ${room.minPlayers} players`
                  : 'Waiting for everyone to be ready'}
              </span>
            )}
            {!inLobby && <Badge tone="warn">Game in progress</Badge>}
          </div>
        </Card>

        <Card title="Settings">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted">Seats</span>
              <select
                disabled={!isHost || !inLobby}
                value={room.maxPlayers}
                onChange={(e) => run('seats', () => api.rooms.settings(room.id, { maxPlayers: Number(e.target.value) }))}
                className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm disabled:opacity-60"
              >
                {Array.from({ length: 16 }, (_, i) => i + 1)
                  .filter((n) => n >= Math.max(room.minPlayers, room.members.length))
                  .slice(0, 8)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n} players
                    </option>
                  ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted">Visibility</span>
              <select
                disabled={!isHost || !inLobby}
                value={room.visibility}
                onChange={(e) =>
                  run('visibility', () => api.rooms.settings(room.id, { visibility: e.target.value as RoomDto['visibility'] }))
                }
                className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm disabled:opacity-60"
              >
                <option value="PRIVATE">Private (code / invite)</option>
                <option value="PUBLIC">Public (listed)</option>
              </select>
            </label>
          </div>
          {ConfigFields && (
            <div className={cn('mt-4 border-t border-line pt-4')}>
              <ConfigFields
                value={configDraft?.value ?? room.config}
                disabled={!isHost || !inLobby}
                onChange={(config) => {
                  const seq = ++draftSeq.current;
                  setConfigDraft({ value: config, seq });
                  void run('config', () => api.rooms.settings(room.id, { config })).finally(() => setConfigDraft((d) => (d?.seq === seq ? null : d)));
                }}
              />
            </div>
          )}
        </Card>
      </div>

      <div className="space-y-6">
        <InviteFriends room={room} />
        <ChatPanel roomId={room.id} />
      </div>
    </div>
  );
}
