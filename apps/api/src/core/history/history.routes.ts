import { Router } from 'express';
import { HistoryQuerySchema } from '@bitlobby/contracts';
import { validate } from '../../shared/validation/validate';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { historyService } from './history.service';

export function historyRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await historyService.list(currentUser(req).id, validate(HistoryQuerySchema, req.query)));
  });

  router.get('/:sessionId', async (req, res) => {
    res.json(await historyService.detail(currentUser(req).id, req.params.sessionId!));
  });

  return router;
}
