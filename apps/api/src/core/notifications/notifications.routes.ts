import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../shared/validation/validate';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { notificationsService } from './notifications.service';

const ListQuery = z.object({
  unread: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export function notificationRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const query = validate(ListQuery, req.query);
    res.json(
      await notificationsService.list(currentUser(req).id, { unreadOnly: query.unread === 'true', limit: query.limit }),
    );
  });

  router.post('/read-all', async (req, res) => {
    await notificationsService.markAllRead(currentUser(req).id);
    res.status(204).end();
  });

  router.post('/:id/read', async (req, res) => {
    await notificationsService.markRead(currentUser(req).id, req.params.id!);
    res.status(204).end();
  });

  return router;
}
