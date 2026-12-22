import { createServer, type Server as HttpServer } from 'node:http';
import { callsService, registerCallSubscribers } from './core/calls/calls.service';
import { callsSocketModule } from './core/calls/calls.socket';
import type { AddressInfo } from 'node:net';
import { createApp } from './app';
import { env } from './config/env';
import { verifyAccessToken } from './core/auth/token.service';
import { chatSocketModule } from './core/chat/chat.socket';
import { registerFriendsSubscribers } from './core/friends/friends.service';
import { gameRegistry } from './core/game-registry/game-registry';
import { registerSessionConnectionSubscribers } from './core/game-sessions/game-session.connection';
import { gameSessionService } from './core/game-sessions/game-session.service';
import { gameSessionSocketModule } from './core/game-sessions/game-session.socket';
import { invitationsService, registerInvitationSubscribers } from './core/invitations/invitations.service';
import { matchmakingSocketModule } from './core/matchmaking/matchmaking.socket';
import { registerNotificationSubscribers } from './core/notifications/notifications.subscribers';
import { registerPresenceSubscribers } from './core/presence/presence.service';
import { presenceSocketModule } from './core/presence/presence.socket';
import { registerRoomSubscribers } from './core/rooms/rooms.service';
import { roomsSocketModule } from './core/rooms/rooms.socket';
import { registerInstalledGames } from './games';
import { logger } from './infrastructure/logging/logger';
import { clockSocketModule } from './infrastructure/socket/clock.socket';
import { socketGateway } from './infrastructure/socket/socket.gateway';
import { createSocketServer } from './infrastructure/socket/socket.server';
import type { AppServer } from './infrastructure/socket/socket.types';
import { startIntervalJob } from './infrastructure/workers/interval-job';

let bootstrapped = false;

/** One-time wiring: install games and connect core modules through platform events. */
export function bootstrapPlatform(): void {
  if (bootstrapped) return;
  bootstrapped = true;
  registerInstalledGames(gameRegistry);
  registerPresenceSubscribers();
  registerFriendsSubscribers();
  registerRoomSubscribers();
  registerNotificationSubscribers();
  registerCallSubscribers();
  registerInvitationSubscribers();
  registerSessionConnectionSubscribers();
}

export interface RunningServer {
  url: string;
  httpServer: HttpServer;
  io: AppServer;
  close(): Promise<void>;
}

export async function startServer(options: { port?: number } = {}): Promise<RunningServer> {
  bootstrapPlatform();
  const httpServer = createServer(createApp());
  const io = createSocketServer(httpServer, {
    corsOrigin: env.CORS_ORIGIN,
    redisUrl: env.REDIS_URL,
    authenticate: verifyAccessToken,
    modules: [
      presenceSocketModule,
      roomsSocketModule,
      chatSocketModule,
      callsSocketModule,
      matchmakingSocketModule,
      gameSessionSocketModule,
      clockSocketModule,
    ],
  });

  await new Promise<void>((resolve) => httpServer.listen(options.port ?? env.PORT, resolve));
  const { port } = httpServer.address() as AddressInfo;

  const resumed = await gameSessionService.resumeActiveSessions();
  const resumedCalls = await callsService.resume();
  const stopCallUpkeep = startIntervalJob('reconcile-calls', 30_000, () => callsService.reconcile());
  const stopInvitationSweep = startIntervalJob('expire-invitations', 60_000, () => invitationsService.expireStale());
  logger.info({ port, games: gameRegistry.list().map((g) => g.id), resumedSessions: resumed, resumedCalls }, 'BitLobby API listening');

  return {
    url: `http://127.0.0.1:${port}`,
    httpServer,
    io,
    async close() {
      stopInvitationSweep();
      stopCallUpkeep();
      callsService.stopTimers();
      gameSessionService.stopTimers();
      socketGateway.detach();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      if (httpServer.listening) await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}
