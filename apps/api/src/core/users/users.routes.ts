import { Router } from 'express';
import { UserSearchSchema } from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { Errors } from '../../shared/errors/app-error';
import { validate } from '../../shared/validation/validate';
import { currentUser, requireAuth } from '../auth/auth.middleware';
import { toCurrentUser, toUserSummary, userSummarySelect } from './user.mapper';

export function userRoutes(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/me', async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: currentUser(req).id } });
    if (!user) throw Errors.notFound('User');
    res.json(toCurrentUser(user));
  });

  router.get('/search', async (req, res) => {
    const { q } = validate(UserSearchSchema, req.query);
    const users = await prisma.user.findMany({
      where: {
        id: { not: currentUser(req).id },
        OR: [
          { username: { startsWith: q.toLowerCase() } },
          { displayName: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: userSummarySelect,
      orderBy: { username: 'asc' },
      take: 10,
    });
    res.json(users.map(toUserSummary));
  });

  return router;
}
