import { Router } from 'express';
import { FriendRequestSchema } from '@bitlobby/contracts';
import { validate } from '../../shared/validation/validate';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { friendsService } from './friends.service';

export function friendRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await friendsService.overview(currentUser(req).id));
  });

  router.post('/requests', async (req, res) => {
    const { username } = validate(FriendRequestSchema, req.body);
    res.status(201).json(await friendsService.request(currentUser(req).id, username));
  });

  router.post('/requests/:id/accept', async (req, res) => {
    await friendsService.accept(currentUser(req).id, req.params.id!);
    res.status(204).end();
  });

  router.delete('/requests/:id', async (req, res) => {
    await friendsService.dismiss(currentUser(req).id, req.params.id!);
    res.status(204).end();
  });

  router.delete('/:userId', async (req, res) => {
    await friendsService.remove(currentUser(req).id, req.params.userId!);
    res.status(204).end();
  });

  return router;
}
