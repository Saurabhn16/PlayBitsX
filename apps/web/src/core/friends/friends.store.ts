import {
  PlatformEvents,
  type FriendRemovedPayload,
  type FriendRequestDto,
  type FriendsOverviewDto,
  type PresenceStatus,
  type PresenceUpdatePayload,
  type UserSummary,
} from '@bitlobby/contracts';
import { create } from 'zustand';
import { registerReset } from '../../infrastructure/state/resettable';
import { useSocketEvent } from '../../infrastructure/socket/use-socket-event';
import { toast } from '../../shared/components/toast';
import { api } from '../api';

const empty: FriendsOverviewDto = { friends: [], incoming: [], outgoing: [] };

interface FriendsState extends FriendsOverviewDto {
  loaded: boolean;
  load(): Promise<void>;
  setPresence(userId: string, status: PresenceStatus): void;
}

export const useFriendsStore = create<FriendsState>((set, get) => ({
  ...empty,
  loaded: false,
  async load() {
    set({ ...(await api.friends.overview()), loaded: true });
  },
  setPresence(userId, status) {
    set({ friends: get().friends.map((f) => (f.user.id === userId ? { ...f, presence: status } : f)) });
  },
}));
registerReset(() => useFriendsStore.setState({ ...empty, loaded: false }));

/** Keeps the friends list and presence live. Mounted once by the app layout. */
export function useFriendsRealtime(): void {
  const { load, setPresence } = useFriendsStore.getState();
  useSocketEvent<FriendRequestDto>(PlatformEvents.friend.requestReceived, () => void load());
  useSocketEvent<{ user: UserSummary }>(PlatformEvents.friend.requestAccepted, ({ user }) => {
    toast.success(`You and ${user.displayName} are now friends`);
    void load();
  });
  useSocketEvent<FriendRemovedPayload>(PlatformEvents.friend.removed, () => void load());
  useSocketEvent<PresenceUpdatePayload>(PlatformEvents.presence.update, ({ userId, status }) => setPresence(userId, status));
}
