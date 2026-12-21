import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { PlatformEvents, type RematchDeclinedPayload, type RoomDto } from '@bitlobby/contracts';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { toast } from '../../../shared/components/toast';
import { Button } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { useResource } from '../../../shared/hooks/use-resource';
import { api } from '../../api';
import { useCurrentUser } from '../../auth/auth.store';

/**
 * Rematch vote for a finished session. Every room member accepts or declines;
 * the server starts the next game when the last member accepts and
 * `session:started` takes everyone to it. A decline sends everyone to the
 * room lobby. The session page keeps the room channel subscribed.
 */
export function RematchControl({ roomId, sessionId }: { roomId: string; sessionId: string }) {
  const me = useCurrentUser();
  const navigate = useNavigate();
  const catalog = useResource(() => api.games.catalog(), []);
  const [room, setRoom] = useState<RoomDto | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api.rooms.get(roomId).then(
      (r) => live && setRoom(r),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [roomId]);
  useSocketEvent<RoomDto>(PlatformEvents.room.updated, (next) => {
    if (next.id === roomId) setRoom(next);
  });
  useSocketEvent<RematchDeclinedPayload>(PlatformEvents.room.rematchDeclined, (e) => {
    if (e.roomId !== roomId) return;
    const who = room?.members.find((m) => m.user.id === e.userId)?.user.displayName;
    toast.info(e.userId === me.id ? 'Rematch declined' : `${who ?? 'A player'} declined the rematch`);
    navigate(routes.room(roomId));
  });

  const supported = catalog.data?.find((g) => g.id === room?.gameId)?.supportedFeatures.rematch;
  const mine = room?.members.find((m) => m.user.id === me.id);
  if (!room || !supported || !mine) return null;

  if (room.status === 'IN_GAME' && room.activeSessionId && room.activeSessionId !== sessionId) {
    const next = room.activeSessionId;
    return <Button onClick={() => navigate(routes.play(next))}>Join rematch</Button>;
  }
  if (room.status !== 'LOBBY') return null;

  const voted = room.members.filter((m) => m.isReady);
  const others = voted.filter((m) => m.user.id !== me.id);
  const tally = `${voted.length}/${room.members.length}`;

  async function act(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const vote = () =>
    act(async () => {
      const result = await api.rooms.rematch(roomId);
      if (result.status === 'started') navigate(routes.play(result.sessionId));
      else setRoom(result.room);
    });
  const cancel = () => act(async () => setRoom(await api.rooms.ready(roomId, false)));
  const decline = () => act(async () => setRoom(await api.rooms.declineRematch(roomId)));
  const declineButton = (
    <Button variant="ghost" size="sm" busy={busy} onClick={decline}>
      Decline
    </Button>
  );

  if (mine.isReady) {
    return (
      <div className="flex items-center gap-2" data-testid="rematch">
        <span className="text-sm text-muted">Waiting for rematch… {tally}</span>
        <Button variant="ghost" size="sm" busy={busy} onClick={cancel}>
          Cancel
        </Button>
        {declineButton}
      </div>
    );
  }

  const tooFew = room.members.length < room.minPlayers;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="rematch">
      {others.length > 0 && (
        <span className="text-sm text-amber-200">
          {others.map((m) => m.user.displayName).join(', ')} {others.length === 1 ? 'wants' : 'want'} a rematch
        </span>
      )}
      <Button busy={busy} disabled={tooFew} title={tooFew ? 'Not enough players left in the room' : undefined} onClick={vote}>
        {others.length > 0 ? `Accept rematch (${tally})` : 'Rematch'}
      </Button>
      {declineButton}
    </div>
  );
}
