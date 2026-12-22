import { Navigate, Outlet, createBrowserRouter, useLocation } from 'react-router';
import { useAuthStore } from '../core/auth/auth.store';
import { LoginPage, RegisterPage } from '../core/auth/pages/AuthPages';
import { CallPage } from '../core/calls/pages/CallPage';
import { GameSessionPage } from '../core/game-sessions/pages/GameSessionPage';
import { HistoryPage, MatchDetailPage } from '../core/history/pages/HistoryPages';
import { LeaderboardPage } from '../core/leaderboards/pages/LeaderboardPage';
import { RoomLobbyPage } from '../core/rooms/pages/RoomLobbyPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { PageSpinner } from '../shared/components/ui';
import { routes } from '../shared/constants/routes';
import { AppLayout, AuthLayout, FriendsPage } from './layouts/AppLayout';

function RequireAuth() {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();
  if (status === 'loading') return <PageSpinner />;
  if (status === 'anonymous') return <Navigate to={routes.login} replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

function GuestOnly() {
  const status = useAuthStore((s) => s.status);
  if (status === 'loading') return <PageSpinner />;
  if (status === 'authenticated') return <Navigate to={routes.home} replace />;
  return <Outlet />;
}

export const router = createBrowserRouter([
  {
    element: <GuestOnly />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: routes.login, element: <LoginPage /> },
          { path: routes.register, element: <RegisterPage /> },
        ],
      },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: '/rooms/:roomId', element: <RoomLobbyPage /> },
          { path: '/calls/:callId', element: <CallPage /> },
          { path: '/play/:sessionId', element: <GameSessionPage /> },
          { path: '/leaderboards', element: <LeaderboardPage /> },
          { path: '/leaderboards/:gameId', element: <LeaderboardPage /> },
          { path: routes.friends, element: <FriendsPage /> },
          { path: routes.history, element: <HistoryPage /> },
          { path: '/history/:sessionId', element: <MatchDetailPage /> },
          { path: '/u/:username', element: <ProfilePage /> },
          { path: routes.settings, element: <SettingsPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to={routes.home} replace /> },
]);
