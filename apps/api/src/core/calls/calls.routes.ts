import { CallUserSchema, CreateCallSchema, UpdateCallSchema } from '@bitlobby/contracts';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { validate } from '../../shared/validation/validate';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { callsService } from './calls.service';

/** Per player: callers are always signed in, and IPs behind the Vercel proxy are shared. */
const perUser = (limit: number) =>
  rateLimit({
    windowMs: 60_000,
    limit: env.NODE_ENV === 'test' ? 1000 : limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `user:${currentUser(req).id}`,
  });

export function callRoutes(): Router {
  const router = Router();
  router.use(requireAuth);
  const tokenLimiter = perUser(30);
  const ringLimiter = perUser(20);

  router.get('/config', (_req, res) => {
    res.json(callsService.config());
  });

  router.post('/', ringLimiter, async (req, res) => {
    res.status(201).json(await callsService.create(currentUser(req).id, validate(CreateCallSchema, req.body)));
  });

  /** Short-lived LiveKit token for a room's call, opening the call if there is none. */
  router.post('/rooms/:roomId/token', tokenLimiter, async (req, res) => {
    res.json(await callsService.issueToken(currentUser(req).id, { roomId: String(req.params.roomId) }));
  });

  router.get('/invitations', async (req, res) => {
    res.json(await callsService.incoming(currentUser(req).id));
  });
  router.post('/invitations/:id/decline', async (req, res) => {
    await callsService.decline(currentUser(req).id, req.params.id!);
    res.status(204).end();
  });
  router.delete('/invitations/:id', async (req, res) => {
    await callsService.cancelInvitation(currentUser(req).id, req.params.id!);
    res.status(204).end();
  });

  router.get('/:callId', async (req, res) => {
    res.json(await callsService.preview(currentUser(req).id, req.params.callId!));
  });
  router.patch('/:callId', async (req, res) => {
    res.json(await callsService.update(currentUser(req).id, req.params.callId!, validate(UpdateCallSchema, req.body)));
  });
  router.post('/:callId/token', tokenLimiter, async (req, res) => {
    res.json(await callsService.issueToken(currentUser(req).id, { callId: String(req.params.callId) }));
  });
  router.post('/:callId/invitations', ringLimiter, async (req, res) => {
    const { userId } = validate(CallUserSchema, req.body);
    res.status(201).json(await callsService.invite(currentUser(req).id, String(req.params.callId), userId));
  });
  router.post('/:callId/remove', async (req, res) => {
    const { userId } = validate(CallUserSchema, req.body);
    res.json(await callsService.removePerson(currentUser(req).id, req.params.callId!, userId));
  });
  router.post('/:callId/end', async (req, res) => {
    await callsService.end(currentUser(req).id, req.params.callId!);
    res.status(204).end();
  });

  return router;
}
