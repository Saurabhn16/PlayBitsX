import type { AuthResponse, CurrentUser, LoginInput, RegisterInput } from '@bitlobby/contracts';
import { create } from 'zustand';
import { ApiError, configureAuth, request } from '../../infrastructure/api/http-client';
import { readJson, writeJson } from '../../infrastructure/storage/local-storage';
import { connectSocket, disconnectSocket } from '../../infrastructure/socket/socket-client';
import { resetAllStores } from '../../infrastructure/state/resettable';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthState {
  status: Status;
  user: CurrentUser | null;
  accessToken: string | null;
  bootstrap(): Promise<void>;
  login(input: LoginInput): Promise<void>;
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
  setUser(user: CurrentUser): void;
}

let refreshing: Promise<string | null> | null = null;

/** Remembers that a refresh cookie probably exists, so anonymous visits skip a doomed refresh. */
const SESSION_HINT_KEY = 'bitlobby:session';

/** Single-flight refresh using the httpOnly refresh cookie. */
function refreshSession(): Promise<string | null> {
  refreshing ??= request<AuthResponse>('POST', '/api/auth/refresh', {}, { auth: false })
    .then((res) => {
      useAuthStore.getState().applySession(res);
      return res.accessToken;
    })
    .catch((err: unknown) => {
      // Server down: sign out locally but keep the hint so a reload can restore the session.
      const unreachable = err instanceof ApiError && err.code === 'SERVER_UNAVAILABLE';
      useAuthStore.getState().clearSession({ keepHint: unreachable });
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export const useAuthStore = create<AuthState & { applySession(res: AuthResponse): void; clearSession(options?: { keepHint?: boolean }): void }>(
  (set, get) => ({
    status: 'loading',
    user: null,
    accessToken: null,

    applySession(res) {
      writeJson(SESSION_HINT_KEY, true);
      set({ status: 'authenticated', user: res.user, accessToken: res.accessToken });
      connectSocket(() => get().accessToken, refreshSession);
    },

    clearSession(options) {
      if (!options?.keepHint) writeJson(SESSION_HINT_KEY, false);
      disconnectSocket();
      resetAllStores();
      set({ status: 'anonymous', user: null, accessToken: null });
    },

    async bootstrap() {
      if (readJson(SESSION_HINT_KEY, false)) await refreshSession();
      else set({ status: 'anonymous' });
    },

    async login(input) {
      get().applySession(await request<AuthResponse>('POST', '/api/auth/login', input, { auth: false }));
    },

    async register(input) {
      get().applySession(await request<AuthResponse>('POST', '/api/auth/register', input, { auth: false }));
    },

    async logout() {
      await request('POST', '/api/auth/logout', {}, { auth: false }).catch(() => undefined);
      get().clearSession();
    },

    setUser(user) {
      set({ user });
    },
  }),
);

configureAuth({ getToken: () => useAuthStore.getState().accessToken, refresh: refreshSession });

export function useCurrentUser(): CurrentUser {
  const user = useAuthStore((s) => s.user);
  if (!user) throw new Error('useCurrentUser used outside an authenticated route');
  return user;
}
