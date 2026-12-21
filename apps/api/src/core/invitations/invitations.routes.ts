import { Router } from 'express';
import { CreateInvitationSchema } from '@bitlobby/contracts';
import { validate } from '../../shared/validation/validate';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { invitationsService } from './invitations.service';

export function invitationRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await invitationsService.listIncoming(currentUser(req).id));
  });

  router.post('/', async (req, res) => {
    const { roomId, inviteeId } = validate(CreateInvitationSchema, req.body);
    res.status(201).json(await invitationsService.create(currentUser(req).id, roomId, inviteeId));
  });

  router.post('/:id/accept', async (req, res) => {
    res.json(await invitationsService.accept(currentUser(req).id, req.params.id!));
  });

  router.post('/:id/decline', async (req, res) => {
    await invitationsService.decline(currentUser(req).id, req.params.id!);
    res.status(204).end();
  });

  router.delete('/:id', async (req, res) => {
    await invitationsService.cancel(currentUser(req).id, req.params.id!);
    res.status(204).end();
  });

  return router;
}
