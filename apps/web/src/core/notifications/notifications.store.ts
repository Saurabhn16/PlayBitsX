import { PlatformEvents, type NotificationDto } from '@bitlobby/contracts';
import { create } from 'zustand';
import { registerReset } from '../../infrastructure/state/resettable';
import { useSocketEvent } from '../../infrastructure/socket/use-socket-event';
import { api } from '../api';

interface NotificationsState {
  items: NotificationDto[];
  unreadCount: number;
  load(): Promise<void>;
  add(n: NotificationDto): void;
  markRead(id: string): Promise<void>;
  markAllRead(): Promise<void>;
}

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  items: [],
  unreadCount: 0,
  async load() {
    set(await api.notifications.list());
  },
  add(n) {
    set({ items: [n, ...get().items].slice(0, 50), unreadCount: get().unreadCount + 1 });
  },
  async markRead(id) {
    const target = get().items.find((n) => n.id === id);
    if (!target || target.readAt) return;
    set({
      items: get().items.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
      unreadCount: Math.max(0, get().unreadCount - 1),
    });
    await api.notifications.read(id);
  },
  async markAllRead() {
    const now = new Date().toISOString();
    set({ items: get().items.map((n) => ({ ...n, readAt: n.readAt ?? now })), unreadCount: 0 });
    await api.notifications.readAll();
  },
}));
registerReset(() => useNotificationsStore.setState({ items: [], unreadCount: 0 }));

export function useNotificationsRealtime(): void {
  useSocketEvent<NotificationDto>(PlatformEvents.notification.new, (n) => useNotificationsStore.getState().add(n));
}
