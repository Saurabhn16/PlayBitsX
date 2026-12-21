import { useNavigate } from 'react-router';
import {
  PlatformEvents,
  type MatchmakingMatchedPayload,
  type MatchmakingStatusDto,
} from '@bitlobby/contracts';
import { create } from 'zustand';
import { emitCommand } from '../../infrastructure/socket/socket-client';
import { registerReset } from '../../infrastructure/state/resettable';
import { useSocketEvent } from '../../infrastructure/socket/use-socket-event';
import { routes } from '../../shared/constants/routes';

interface MatchmakingState {
  status: MatchmakingStatusDto;
  join(gameId: string, playerCount: number): Promise<void>;
  leave(): Promise<void>;
}

export const useMatchmakingStore = create<MatchmakingState>((set) => ({
  status: { state: 'idle' },
  async join(gameId, playerCount) {
    set({ status: await emitCommand<MatchmakingStatusDto>(PlatformEvents.matchmaking.join, { gameId, playerCount }) });
  },
  async leave() {
    await emitCommand(PlatformEvents.matchmaking.leave);
    set({ status: { state: 'idle' } });
  },
}));
registerReset(() => useMatchmakingStore.setState({ status: { state: 'idle' } }));

export function useMatchmakingRealtime(): void {
  const navigate = useNavigate();
  useSocketEvent<MatchmakingStatusDto>(PlatformEvents.matchmaking.status, (status) =>
    useMatchmakingStore.setState({ status }),
  );
  useSocketEvent<MatchmakingMatchedPayload>(PlatformEvents.matchmaking.matched, ({ sessionId }) => {
    useMatchmakingStore.setState({ status: { state: 'idle' } });
    navigate(routes.play(sessionId));
  });
}
