import { randomUUID } from 'node:crypto';
import { callsService } from '../../../src/core/calls/calls.service';
import type { Ack, AuthResponse, RoomDto } from '@bitlobby/contracts';
import { io as connect, type Socket } from 'socket.io-client';
import { matchmakingService } from '../../../src/core/matchmaking/matchmaking.service';
import { presenceService } from '../../../src/core/presence/presence.service';
import { prisma } from '../../../src/infrastructure/database/prisma';
import { startServer, type RunningServer } from '../../../src/server';

export { prisma };

export async function startTestServer(): Promise<RunningServer> {
  return startServer({ port: 0 });
}

/** Empties every table (keeps the migration history). */
export async function resetDatabase(): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  // Sockets of the previous test may still be disconnecting, and the server's presence listeners
  // read sessions while we take exclusive locks: Postgres picks one side of that deadlock to
  // abort (40P01), and the remedy is to retry.
  for (let attempt = 1; tables.length; attempt++) {
    try {
      await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
      break;
    } catch (err) {
      if (attempt >= 5 || !String((err as Error).message).includes('40P01')) throw err;
      await new Promise((r) => setTimeout(r, 50 * attempt));
    }
  }
  presenceService.reset();
  matchmakingService.reset();
  callsService.reset();
}

export interface HttpResult<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

export class ApiClient {
  constructor(
    private readonly baseUrl: string,
    public token?: string,
  ) {}

  async request<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<HttpResult<T>> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  }

  get = <T = any>(path: string) => this.request<T>('GET', path);
  post = <T = any>(path: string, body: unknown = {}, headers?: Record<string, string>) =>
    this.request<T>('POST', path, body, headers);
  patch = <T = any>(path: string, body: unknown) => this.request<T>('PATCH', path, body);
  delete = <T = any>(path: string) => this.request<T>('DELETE', path);
}

export interface TestPlayer {
  id: string;
  username: string;
  api: ApiClient;
  socket: Socket;
  auth: AuthResponse;
  refreshCookie: string;
}

let counter = 0;

export async function createPlayer(server: RunningServer, name?: string): Promise<TestPlayer> {
  const username = name ?? `player${++counter}_${Math.random().toString(36).slice(2, 7)}`;
  const anon = new ApiClient(server.url);
  const res = await anon.post<AuthResponse>('/api/auth/register', {
    email: `${username}@example.test`,
    username,
    password: 'correct-horse-battery',
  });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  const socket = await connectSocket(server.url, res.body.accessToken);
  return {
    id: res.body.user.id,
    username: res.body.user.username,
    api: new ApiClient(server.url, res.body.accessToken),
    socket,
    auth: res.body,
    refreshCookie: (res.headers.get('set-cookie') ?? '').split(';')[0]!,
  };
}

export async function connectSocket(url: string, token: string): Promise<Socket> {
  const socket = connect(url, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  return socket;
}

export function emitAck<T = any>(socket: Socket, event: string, payload: unknown = {}): Promise<Ack<T>> {
  return socket.timeout(10_000).emitWithAck(event, payload) as Promise<Ack<T>>;
}

export async function emitOk<T = any>(socket: Socket, event: string, payload: unknown = {}): Promise<T> {
  const ack = await emitAck<T>(socket, event, payload);
  if (!ack.ok) throw new Error(`${event} failed: ${ack.error.code} ${ack.error.message}`);
  return ack.data;
}

/** Records every payload of an event so tests can assert on history and await future ones. */
export class EventRecorder<T = any> {
  readonly received: T[] = [];
  private waiters: { predicate: (p: T) => boolean; resolve: (p: T) => void }[] = [];

  constructor(socket: Socket, event: string) {
    socket.on(event, (payload: T) => {
      this.received.push(payload);
      this.waiters = this.waiters.filter((w) => {
        if (!w.predicate(payload)) return true;
        w.resolve(payload);
        return false;
      });
    });
  }

  last(): T | undefined {
    return this.received[this.received.length - 1];
  }

  next(predicate: (p: T) => boolean = () => true, timeoutMs = 10_000): Promise<T> {
    const existing = this.received.find(predicate);
    if (existing) return Promise.resolve(existing);
    return this.nextNew(predicate, timeoutMs);
  }

  /** Waits for a payload that arrives after this call. */
  nextNew(predicate: (p: T) => boolean = () => true, timeoutMs = 10_000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for event')), timeoutMs);
      this.waiters.push({
        predicate,
        resolve: (p) => {
          clearTimeout(timer);
          resolve(p);
        },
      });
    });
  }
}

export const requestId = () => randomUUID();

/** Host creates a room, everyone else joins by code and readies up. */
export async function setupRoom(
  players: TestPlayer[],
  config: Record<string, unknown> = { turnTimeLimitSeconds: 120, setupTimeLimitSeconds: 180 },
  maxPlayers = 5,
  gameId = 'bingo',
): Promise<RoomDto> {
  const [host, ...guests] = players;
  const created = await host!.api.post<RoomDto>('/api/rooms', { gameId, maxPlayers, config });
  if (created.status !== 201) throw new Error(`create room failed: ${JSON.stringify(created.body)}`);
  for (const guest of guests) {
    const joined = await guest.api.post<RoomDto>('/api/rooms/join', { code: created.body.code });
    if (joined.status !== 200) throw new Error(`join failed: ${JSON.stringify(joined.body)}`);
    await guest.api.post(`/api/rooms/${created.body.id}/ready`, { ready: true });
  }
  for (const p of players) await emitOk(p.socket, 'room:subscribe', { roomId: created.body.id });
  return created.body;
}

export function closeAll(players: TestPlayer[]): void {
  for (const p of players) p.socket.disconnect();
}
