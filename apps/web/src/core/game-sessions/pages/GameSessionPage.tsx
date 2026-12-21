import { Suspense, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { PlatformEvents, type SessionEndedPayload } from '@bitlobby/contracts';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { emitCommand } from '../../../infrastructure/socket/socket-client';
import { useOnConnect, useSocketEvent } from '../../../infrastructure/socket/use-socket-event';
import { toast } from '../../../shared/components/toast';
import { Card, PageSpinner } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { useResource } from '../../../shared/hooks/use-resource';
import { api } from '../../api';
import { useCurrentUser } from '../../auth/auth.store';
import { ChatPanel } from '../../chat/components/ChatPanel';
import { useGameModule } from '../game-modules';
import { useCallRoom } from '../../calls/use-call-room';
import { RematchControl } from '../../rooms/components/RematchControl';

/**
 * Platform shell of every game: loads the session, subscribes the session and
 * room channels, then hands over to the game module's own view.
 */
export function GameSessionPage() {
  const { sessionId = '' } = useParams();
  const me = useCurrentUser();
  const navigate = useNavigate();
  const session = useResource(() => api.sessions.get(sessionId), [sessionId]);
  const module = useGameModule(session.data?.gameId);
  const roomId = session.data?.roomId;
  const isPlayer = Boolean(session.data?.players.some((p) => p.user.id === me.id));
  useCallRoom(isPlayer ? roomId : undefined);

  useOnConnect(() => {
    if (!roomId) return;
    void emitCommand(PlatformEvents.session.subscribe, { sessionId }).catch(() => undefined);
    void emitCommand(PlatformEvents.room.subscribe, { roomId }).catch(() => undefined);
    return () => {
      void emitCommand(PlatformEvents.session.unsubscribe, { sessionId }).catch(() => undefined);
      void emitCommand(PlatformEvents.room.unsubscribe, { roomId }).catch(() => undefined);
    };
  }, [sessionId, roomId]);

  useSocketEvent<SessionEndedPayload>(PlatformEvents.session.ended, (e) => {
    if (e.sessionId === sessionId) void session.reload();
  });

  const leave = useCallback(async () => {
    try {
      await api.sessions.leave(sessionId);
      navigate(routes.home);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }, [sessionId, navigate]);

  const backToRoom = useCallback(() => {
    if (roomId) navigate(routes.room(roomId));
  }, [roomId, navigate]);

  if (session.loading && !session.data) return <PageSpinner />;
  if (session.error || !session.data) {
    return (
      <Card>
        <p className="text-sm text-rose-300">{session.error?.message ?? 'Game not found'}</p>
        <Link to={routes.home} className="mt-3 inline-block text-sm text-indigo-300 hover:underline">
          Back to dashboard
        </Link>
      </Card>
    );
  }
  if (!module) return <Card>This client does not support “{session.data.gameId}” yet.</Card>;

  const { SessionView } = module;
  return (
    <Suspense fallback={<PageSpinner />}>
      <SessionView
        key={session.data.id}
        session={session.data}
        me={me}
        chat={<ChatPanel roomId={session.data.roomId} />}
        leave={leave}
        backToRoom={backToRoom}
        rematch={
          isPlayer && session.data.status !== 'ACTIVE' ? (
            <RematchControl roomId={session.data.roomId} sessionId={session.data.id} />
          ) : null
        }
      />
    </Suspense>
  );
}
