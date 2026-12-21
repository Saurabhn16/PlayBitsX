import { useNavigate } from 'react-router';
import { PlatformEvents, type SessionStartedPayload } from '@bitlobby/contracts';
import { useSocketEvent } from '../../infrastructure/socket/use-socket-event';
import { routes } from '../../shared/constants/routes';

/** Takes every player to the game as soon as a session they belong to starts. */
export function useSessionStartNavigation(): void {
  const navigate = useNavigate();
  useSocketEvent<SessionStartedPayload>(PlatformEvents.session.started, ({ sessionId }) => navigate(routes.play(sessionId)));
}
