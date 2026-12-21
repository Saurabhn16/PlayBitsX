import { Router } from 'express';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { gameSessionService } from './game-session.service';

export function sessionRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  /** The caller's running session, if any (used to offer "resume game"). */
  router.get('/active', async (req, res) => {
    res.json(await gameSessionService.activeSessionFor(currentUser(req).id));
  });

  router.get('/:sessionId', async (req, res) => {
    res.json(await gameSessionService.getSession(req.params.sessionId!, currentUser(req).id));
  });

  /** Forfeit: leave a running session but stay in the room. */
  router.post('/:sessionId/leave', async (req, res) => {
    await gameSessionService.leave(req.params.sessionId!, currentUser(req).id);
    res.status(204).end();
  });

  return router;
}
