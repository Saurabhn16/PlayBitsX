import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { callsService } from './calls.service';

export function callRoutes(): Router {
  const router = Router();
  router.use(requireAuth);
  const tokenLimiter = rateLimit({
    windowMs: 60_000,
    limit: env.NODE_ENV === 'test' ? 1000 : 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    // Per player: callers are always signed in, and IPs behind the Vercel proxy are shared.
    keyGenerator: (req) => `user:${currentUser(req).id}`,
  });

  router.get('/config', (_req, res) => {
    res.json(callsService.config());
  });

  /** Short-lived LiveKit token for the room's call; members of open rooms only. */
  router.post('/rooms/:roomId/token', tokenLimiter, async (req, res) => {
    res.json(await callsService.issueToken(currentUser(req).id, String(req.params.roomId)));
  });

  return router;
}
