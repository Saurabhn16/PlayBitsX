import { Router } from 'express';
import { UpdateProfileSchema, type ProfileDto } from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { Errors } from '../../shared/errors/app-error';
import { validate } from '../../shared/validation/validate';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { historyService } from '../history/history.service';
import { toStatsDto } from '../leaderboards/stats.mapper';
import { presenceService } from '../presence/presence.service';
import { toCurrentUser, toUserSummary } from '../users/user.mapper';
import { favouriteOpponent, headToHead } from './profile-insights';

async function getProfile(username: string, viewerId: string): Promise<ProfileDto> {
  const user = await prisma.user.findUnique({ where: { username: username.toLowerCase() }, include: { stats: true } });
  if (!user) throw Errors.notFound('Player');
  // Match history and the favourite opponent are visible on your own profile only.
  const own = user.id === viewerId;
  const [recentMatches, favourite, versus] = await Promise.all([
    own ? historyService.list(user.id, { limit: 10 }) : [],
    own ? favouriteOpponent(user.id) : null,
    own ? null : headToHead(viewerId, user.id),
  ]);
  return {
    user: toUserSummary(user),
    bio: user.bio,
    memberSince: user.createdAt.toISOString(),
    presence: presenceService.statusOf(user.id),
    stats: user.stats.map(toStatsDto),
    recentMatches,
    favouriteOpponent: favourite,
    headToHead: versus,
  };
}

export function profileRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.patch('/me', async (req, res) => {
    const input = validate(UpdateProfileSchema, req.body);
    const user = await prisma.user.update({ where: { id: currentUser(req).id }, data: input });
    res.json(toCurrentUser(user));
  });

  router.get('/:username', async (req, res) => {
    res.json(await getProfile(req.params.username!, currentUser(req).id));
  });

  return router;
}
