import { Router } from 'express';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { blocksService } from './blocks.service';

export function blockRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await blocksService.list(currentUser(req).id));
  });
  router.put('/:userId', async (req, res) => {
    await blocksService.block(currentUser(req).id, req.params.userId!);
    res.status(204).end();
  });
  router.delete('/:userId', async (req, res) => {
    await blocksService.unblock(currentUser(req).id, req.params.userId!);
    res.status(204).end();
  });

  return router;
}
