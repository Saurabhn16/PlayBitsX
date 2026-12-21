export const routes = {
  home: '/',
  login: '/login',
  register: '/register',
  room: (roomId: string) => `/rooms/${roomId}`,
  play: (sessionId: string) => `/play/${sessionId}`,
  leaderboard: (gameId?: string) => (gameId ? `/leaderboards/${gameId}` : '/leaderboards'),
  friends: '/friends',
  history: '/history',
  match: (sessionId: string) => `/history/${sessionId}`,
  profile: (username: string) => `/u/${username}`,
  settings: '/settings',
} as const;
