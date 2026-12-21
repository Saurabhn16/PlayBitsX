import type { Ack } from '@bitlobby/contracts';
import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import { syncServerClock } from './server-clock';
import { ApiError } from '../api/http-client';

// The socket may live on another origin than the HTTP API (e.g. HTTP proxied by the host,
// WebSockets straight to the API server). It authenticates with the access token, not cookies.
const SOCKET_URL =
  (import.meta.env.VITE_SOCKET_URL as string | undefined) || (import.meta.env.VITE_API_URL as string | undefined) || undefined;

interface SocketState {
  socket: Socket | null;
  connected: boolean;
}

export const useSocketStore = create<SocketState>(() => ({ socket: null, connected: false }));

/**
 * One authenticated connection per tab. The token is read on every
 * (re)connect, so refreshed tokens are picked up automatically.
 */
export function connectSocket(getToken: () => string | null, refresh: () => Promise<string | null>): Socket {
  const existing = useSocketStore.getState().socket;
  if (existing) return existing;

  const socket = io(SOCKET_URL ?? '/', {
    auth: (cb) => cb({ token: getToken() }),
    transports: ['websocket', 'polling'],
  });
  socket.on('connect', () => {
    useSocketStore.setState({ connected: true });
    void syncServerClock(socket);
  });
  socket.on('disconnect', () => useSocketStore.setState({ connected: false }));
  socket.on('connect_error', async (err) => {
    if (err.message !== 'UNAUTHORIZED') return;
    if (await refresh()) socket.connect();
  });
  useSocketStore.setState({ socket });
  return socket;
}

export function disconnectSocket(): void {
  useSocketStore.getState().socket?.disconnect();
  useSocketStore.setState({ socket: null, connected: false });
}

export function getSocket(): Socket | null {
  return useSocketStore.getState().socket;
}

/** Emits a command and resolves with its ack data; rejects with ApiError on `{ ok: false }`. */
export async function emitCommand<T>(event: string, payload: unknown = {}): Promise<T> {
  const socket = getSocket();
  if (!socket) throw new ApiError(0, 'DISCONNECTED', 'Not connected');
  const ack = (await socket.timeout(10_000).emitWithAck(event, payload)) as Ack<T>;
  if (!ack.ok) throw ApiError.from(0, ack.error);
  return ack.data;
}

/** Sends an event without waiting for a reply (e.g. relayed canvas strokes). Dropped while offline. */
export function emitEvent(event: string, payload: unknown): void {
  getSocket()?.emit(event, payload);
}
