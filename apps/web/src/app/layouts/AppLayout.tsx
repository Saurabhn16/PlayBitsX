import { useCallback, useEffect, useRef, useState, type ComponentType, type SVGProps } from 'react';
import { CallDock } from '../../core/calls/components/CallDock';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAuthStore, useCurrentUser } from '../../core/auth/auth.store';
import { FriendsPanel } from '../../core/friends/components/FriendsPanel';
import { useFriendsRealtime, useFriendsStore } from '../../core/friends/friends.store';
import { useSessionStartNavigation } from '../../core/game-sessions/use-session-navigation';
import { useInvitationsRealtime } from '../../core/invitations/invitations.store';
import { useMatchmakingRealtime } from '../../core/matchmaking/matchmaking.store';
import { NotificationBell } from '../../core/notifications/components/NotificationBell';
import { useNotificationsRealtime } from '../../core/notifications/notifications.store';
import { useSocketStore } from '../../infrastructure/socket/socket-client';
import { FriendsIcon, HistoryIcon, PlayIcon, TrophyIcon } from '../../shared/components/icons';
import { Avatar } from '../../shared/components/ui';
import { routes } from '../../shared/constants/routes';
import { useClickOutside } from '../../shared/hooks/use-click-outside';
import { cn } from '../../shared/utilities/format';

interface NavItem {
  to: string;
  label: string;
  short: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  end?: boolean;
  /** Hidden where the friends sidebar is visible (2xl and up). */
  sidebarDuplicate?: boolean;
}

const nav: NavItem[] = [
  { to: routes.home, label: 'Play', short: 'Play', icon: PlayIcon, end: true },
  { to: routes.friends, label: 'Friends', short: 'Friends', icon: FriendsIcon, sidebarDuplicate: true },
  { to: routes.leaderboard(), label: 'Leaderboards', short: 'Ranks', icon: TrophyIcon },
  { to: routes.history, label: 'History', short: 'History', icon: HistoryIcon },
];

/**
 * Responsive shell. Layout follows screen width (no manual toggle):
 * phones (< md) get a compact header + bottom tab bar, tablets/desktops a top
 * nav, and very wide screens (2xl) a permanent friends sidebar.
 */
export function AppLayout() {
  const user = useCurrentUser();
  const connected = useSocketStore((s) => s.connected);
  const pendingRequests = useFriendsStore((s) => s.incoming.length);
  const loadFriends = useFriendsStore((s) => s.load);

  useFriendsRealtime();
  useNotificationsRealtime();
  useInvitationsRealtime(user.id);
  useMatchmakingRealtime();
  useSessionStartNavigation();

  useEffect(() => {
    void loadFriends().catch(() => undefined);
  }, [loadFriends]);

  const badgeFor = (item: NavItem) => (item.to === routes.friends ? pendingRequests : 0);

  return (
    <div className="min-h-full">
      <header data-app-header className="sticky top-0 z-30 border-b border-line bg-[#0b1020]/85 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-3 sm:gap-6 sm:px-4">
          <Link to={routes.home} className="flex shrink-0 items-center gap-2 font-black tracking-tight">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-sm text-white">
              B
            </span>
            BitLobby
          </Link>
          <nav className="hidden gap-1 md:flex">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'relative rounded-lg px-3 py-1.5 text-sm',
                    isActive ? 'bg-white/10 text-ink' : 'text-muted hover:text-ink',
                    item.sidebarDuplicate && '2xl:hidden',
                  )
                }
              >
                {item.label}
                <CountBadge count={badgeFor(item)} className="-right-1 -top-1" />
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <span
              title={connected ? 'Connected' : 'Connecting…'}
              className={cn('h-2 w-2 rounded-full', connected ? 'bg-emerald-400' : 'animate-pulse bg-amber-400')}
            />
            <NotificationBell />
            <UserMenu />
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 px-3 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-4 sm:pt-6 md:pb-8 2xl:grid-cols-[1fr_300px]">
        <main className="min-w-0">
          <Outlet />
        </main>
        <aside className="hidden 2xl:block">
          <div className="sticky top-20">
            <FriendsPanel />
          </div>
        </aside>
      </div>

      <MobileTabBar badgeFor={badgeFor} />
      <CallDock />
    </div>
  );
}

function MobileTabBar({ badgeFor }: { badgeFor(item: NavItem): number }) {
  return (
    <nav
      aria-label="Main"
      data-app-tabbar
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-[#0b1020]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className="grid grid-cols-4">
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn('flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium', isActive ? 'text-indigo-300' : 'text-muted')
            }
          >
            <span className="relative">
              <item.icon className="h-6 w-6" />
              <CountBadge count={badgeFor(item)} className="-right-2 -top-1" />
            </span>
            {item.short}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function UserMenu() {
  const user = useCurrentUser();
  const logout = useAuthStore((s) => s.logout);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);
  useEffect(close, [location.pathname, close]);

  const item = 'block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-white/5';
  return (
    <div className="relative" ref={ref}>
      <button
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-lg p-1 hover:bg-white/5 sm:px-2"
      >
        <Avatar user={user} size={30} />
        <span className="hidden max-w-32 truncate text-sm lg:inline">{user.displayName}</span>
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-2xl">
          <p className="truncate px-3 py-2 text-xs text-muted">@{user.username}</p>
          <Link to={routes.profile(user.username)} className={item}>
            Profile
          </Link>
          <Link to={routes.settings} className={item}>
            Settings
          </Link>
          <button onClick={() => void logout()} className={cn(item, 'text-rose-300')}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function CountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span className={cn('absolute min-w-4 rounded-full bg-rose-500 px-1 text-center text-[10px] font-bold leading-4 text-white', className)}>
      {count > 9 ? '9+' : count}
    </span>
  );
}

export function FriendsPage() {
  return (
    <div className="mx-auto max-w-xl">
      <FriendsPanel />
    </div>
  );
}

export function AuthLayout() {
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xl font-black text-white">
            B
          </span>
          <p className="mt-3 text-lg font-black tracking-tight">BitLobby</p>
          <p className="text-sm text-muted">Play with friends in real time.</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface/80 p-5 backdrop-blur sm:p-6">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
