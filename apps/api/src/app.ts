import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { authRoutes } from './core/auth/auth.routes';
import { blockRoutes } from './core/blocks/blocks.routes';
import { callRoutes } from './core/calls/calls.routes';
import { chatRoutes } from './core/chat/chat.routes';
import { friendRoutes } from './core/friends/friends.routes';
import { gameRoutes } from './core/game-registry/games.routes';
import { sessionRoutes } from './core/game-sessions/game-session.routes';
import { historyRoutes } from './core/history/history.routes';
import { invitationRoutes } from './core/invitations/invitations.routes';
import { leaderboardRoutes } from './core/leaderboards/leaderboards.routes';
import { notificationRoutes } from './core/notifications/notifications.routes';
import { profileRoutes } from './core/profiles/profiles.routes';
import { roomRoutes } from './core/rooms/rooms.routes';
import { userRoutes } from './core/users/users.routes';
import { prisma } from './infrastructure/database/prisma';
import { errorHandler, notFoundHandler } from './infrastructure/http/error-handler';
import { requestLogger } from './infrastructure/logging/request-logger';

export function createApp(): Express {
  const app = express();
  // Client IPs (rate limits) come from X-Forwarded-For, counting back this many proxies.
  if (env.TRUST_PROXY > 0) app.set('trust proxy', env.TRUST_PROXY);

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(requestLogger);

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'unreachable' });
    }
  });

  app.use('/api/auth', authRoutes());
  app.use('/api/users', userRoutes());
  app.use('/api/profiles', profileRoutes());
  app.use('/api/friends', friendRoutes());
  app.use('/api/blocks', blockRoutes());
  app.use('/api/notifications', notificationRoutes());
  app.use('/api/invitations', invitationRoutes());
  app.use('/api/games', gameRoutes());
  app.use('/api/rooms', roomRoutes());
  app.use('/api/sessions', sessionRoutes());
  app.use('/api/chat', chatRoutes());
  app.use('/api/calls', callRoutes());
  app.use('/api/leaderboards', leaderboardRoutes());
  app.use('/api/history', historyRoutes());

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
