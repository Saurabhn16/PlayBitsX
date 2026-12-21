import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import { Server } from 'socket.io';
import { channels } from '../../shared/constants/channels';
import type { AuthUser } from '../../shared/types/auth';
import { logger } from '../logging/logger';
import { createRedisPubSub } from '../redis/redis-client';
import { socketGateway } from './socket.gateway';
import type { AppServer, AppSocket, SocketModule } from './socket.types';

export interface SocketServerOptions {
  corsOrigin: string[];
  redisUrl?: string;
  /** Verifies the handshake token; throws when invalid. */
  authenticate(token: string): AuthUser;
  modules: SocketModule[];
}

export function createSocketServer(httpServer: HttpServer, options: SocketServerOptions): AppServer {
  const io: AppServer = new Server(httpServer, {
    cors: { origin: options.corsOrigin, credentials: true },
    pingInterval: 20_000,
    pingTimeout: 20_000,
  });

  const redis = createRedisPubSub(options.redisUrl);
  if (redis) {
    io.adapter(createAdapter(redis.pub, redis.sub));
    logger.info('socket.io redis adapter enabled');
    httpServer.once('close', () => {
      redis.pub.disconnect();
      redis.sub.disconnect();
    });
  }

  io.use((socket, next) => {
    const token = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
    if (typeof token !== 'string' || token.length === 0) return next(new Error('UNAUTHORIZED'));
    try {
      socket.data.user = options.authenticate(token);
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket: AppSocket) => {
    const { user } = socket.data;
    void socket.join(channels.user(user.id));
    for (const module of options.modules) module.register(socket);
    socket.on('disconnect', () => {
      for (const module of options.modules) {
        void Promise.resolve(module.onDisconnect?.(socket)).catch((err) =>
          logger.error({ err, module: module.name }, 'socket disconnect handler failed'),
        );
      }
    });
  });

  socketGateway.attach(io);
  return io;
}
