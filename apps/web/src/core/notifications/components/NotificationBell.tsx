import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { NotificationDto } from '@bitlobby/contracts';
import { BellIcon } from '../../../shared/components/icons';
import { Button } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { useClickOutside } from '../../../shared/hooks/use-click-outside';
import { cn, timeAgo } from '../../../shared/utilities/format';
import { useNotificationsStore } from '../notifications.store';

function targetOf(n: NotificationDto): string | null {
  const data = n.data as { sessionId?: string; callId?: string };
  if (n.type === 'GAME_RESULT' && data.sessionId) return routes.match(data.sessionId);
  if (n.type === 'MISSED_CALL' && data.callId) return routes.call(data.callId);
  return null;
}

export function NotificationBell() {
  const { items, unreadCount, load, markRead, markAllRead } = useNotificationsStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);

  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);

  return (
    <div className="relative" ref={ref}>
      <button
        aria-label="Notifications"
        onClick={() => setOpen(!open)}
        className="relative rounded-lg p-2 text-muted hover:bg-white/5 hover:text-ink"
      >
        <BellIcon className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed inset-x-2 top-[calc(3.75rem+env(safe-area-inset-top))] z-40 overflow-hidden rounded-xl border border-line bg-surface shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80">
          <div className="flex items-center justify-between border-b border-line px-4 py-2">
            <span className="text-sm font-semibold">Notifications</span>
            <Button size="sm" variant="ghost" onClick={() => void markAllRead()} disabled={unreadCount === 0}>
              Mark all read
            </Button>
          </div>
          <div className="max-h-[70vh] overflow-y-auto sm:max-h-96">
            {items.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted">You're all caught up.</p>}
            {items.map((n) => (
              <button
                key={n.id}
                onClick={() => {
                  void markRead(n.id);
                  const to = targetOf(n);
                  if (to) {
                    setOpen(false);
                    navigate(to);
                  }
                }}
                className={cn('block w-full border-b border-line/50 px-4 py-3 text-left hover:bg-white/5', !n.readAt && 'bg-indigo-500/5')}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{n.title}</span>
                  {!n.readAt && <span className="h-2 w-2 rounded-full bg-indigo-400" />}
                </span>
                <span className="block text-xs text-muted">{n.body}</span>
                <span className="mt-1 block text-[11px] text-muted/70">{timeAgo(n.createdAt)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
