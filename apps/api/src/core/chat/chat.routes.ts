import { Router } from 'express';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { chatService } from './chat.service';

export function chatRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/rooms/:roomId/messages', async (req, res) => {
    res.json(await chatService.recent(currentUser(req).id, req.params.roomId!));
  });

  return router;
}
