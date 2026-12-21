import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { PlatformEvents, type SessionEndedPayload, type SessionPlayerConnectionPayload } from '@bitlobby/contracts';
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
import { GameShell } from '../components/GameShell';
import { PlayerRecord } from '../components/PlayerRecord';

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

  // Players' connections, kept live from presence. Changes announced before we
  // joined the session channel are missed, so the session is reloaded once joined.
  const [connection, setConnection] = useState<Record<string, boolean>>({});
  const refreshPlayers = () => void session.reload().then(() => setConnection({}));
  useEffect(() => setConnection({}), [sessionId]);
  useSocketEvent<SessionPlayerConnectionPayload>(PlatformEvents.session.playerConnection, (e) => {
    if (e.sessionId === sessionId) setConnection((c) => ({ ...c, [e.userId]: e.connected }));
  });
  const liveSession = useMemo(
    () =>
      session.data && {
        ...session.data,
        players: session.data.players.map((p) => ({ ...p, connected: connection[p.user.id] ?? p.connected })),
      },
    [session.data, connection],
  );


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
  if (session.error || !session.data || !liveSession) {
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
        session={liveSession}
        me={me}
        chat={<ChatPanel roomId={session.data.roomId} />}
        leave={leave}
        backToRoom={backToRoom}
        rematch={
          isPlayer && session.data.status !== 'ACTIVE' ? (
            <RematchControl roomId={session.data.roomId} sessionId={session.data.id} />
          ) : null
        }
        Shell={GameShell}
        playerStats={
          isPlayer && session.data.status !== 'ACTIVE' ? <PlayerRecord gameId={session.data.gameId} sessionId={session.data.id} /> : null
        }
      />
      {/* After the view: inside the same Suspense boundary, this subscribes only once the
          (lazily loaded) game view is mounted and listening for the server's snapshot. */}
      {roomId && <SessionSubscription sessionId={sessionId} roomId={roomId} onSubscribed={refreshPlayers} />}
    </Suspense>
  );
}

/**
 * Joins the session and room channels while mounted (and again after each reconnect).
 * The server answers a session subscribe with a state snapshot.
 */
function SessionSubscription({ sessionId, roomId, onSubscribed }: { sessionId: string; roomId: string; onSubscribed(): void }) {
  const subscribed = useRef(onSubscribed);
  subscribed.current = onSubscribed;
  useOnConnect(() => {
    void emitCommand(PlatformEvents.session.subscribe, { sessionId })
      .then(() => subscribed.current())
      .catch(() => undefined);
    void emitCommand(PlatformEvents.room.subscribe, { roomId }).catch(() => undefined);
    return () => {
      void emitCommand(PlatformEvents.session.unsubscribe, { sessionId }).catch(() => undefined);
      void emitCommand(PlatformEvents.room.unsubscribe, { roomId }).catch(() => undefined);
    };
  }, [sessionId, roomId]);
  return null;
}
