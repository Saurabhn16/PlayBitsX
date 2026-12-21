import { Router } from 'express';
import {
  CreateRoomSchema,
  JoinRoomByCodeSchema,
  KickPlayerSchema,
  ListRoomsQuerySchema,
  SetReadySchema,
  UpdateRoomSettingsSchema,
} from '@bitlobby/contracts';
import { validate } from '../../shared/validation/validate';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { roomsService } from './rooms.service';

export function roomRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const { gameId } = validate(ListRoomsQuerySchema, req.query);
    res.json(await roomsService.listPublic(gameId));
  });

  router.get('/mine', async (req, res) => {
    res.json(await roomsService.listMine(currentUser(req).id));
  });

  router.post('/', async (req, res) => {
    res.status(201).json(await roomsService.create(currentUser(req).id, validate(CreateRoomSchema, req.body)));
  });

  router.post('/join', async (req, res) => {
    const { code } = validate(JoinRoomByCodeSchema, req.body);
    res.json(await roomsService.joinByCode(currentUser(req).id, code));
  });

  router.get('/:roomId', async (req, res) => {
    res.json(await roomsService.get(req.params.roomId!, currentUser(req).id));
  });

  router.post('/:roomId/join', async (req, res) => {
    const room = await roomsService.get(req.params.roomId!, currentUser(req).id);
    res.json(await roomsService.join(currentUser(req).id, room.id));
  });

  router.post('/:roomId/leave', async (req, res) => {
    await roomsService.leave(currentUser(req).id, req.params.roomId!);
    res.status(204).end();
  });

  router.post('/:roomId/ready', async (req, res) => {
    const { ready } = validate(SetReadySchema, req.body);
    res.json(await roomsService.setReady(currentUser(req).id, req.params.roomId!, ready));
  });

  router.patch('/:roomId/settings', async (req, res) => {
    const input = validate(UpdateRoomSettingsSchema, req.body);
    res.json(await roomsService.updateSettings(currentUser(req).id, req.params.roomId!, input));
  });

  router.post('/:roomId/kick', async (req, res) => {
    const { userId } = validate(KickPlayerSchema, req.body);
    res.json(await roomsService.kick(currentUser(req).id, req.params.roomId!, userId));
  });

  router.post('/:roomId/start', async (req, res) => {
    res.status(201).json(await roomsService.start(currentUser(req).id, req.params.roomId!));
  });

  router.post('/:roomId/rematch', async (req, res) => {
    res.json(await roomsService.rematch(currentUser(req).id, req.params.roomId!));
  });

  router.post('/:roomId/rematch/decline', async (req, res) => {
    res.json(await roomsService.declineRematch(currentUser(req).id, req.params.roomId!));
  });

  return router;
}
