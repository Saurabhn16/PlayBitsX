import { Router } from 'express';
import { LimitQuerySchema, type LeaderboardDto } from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { validate } from '../../shared/validation/validate';
import { requireAuth } from '../auth/auth.middleware';
import { requireGame } from '../game-registry/game-registry';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';
import { winRate } from './stats.mapper';

/** Per-game leaderboard from PlayerGameStats: most wins, then best win rate. */
export async function getLeaderboard(gameId: string, limit: number): Promise<LeaderboardDto> {
  requireGame(gameId);
  const rows = await prisma.playerGameStats.findMany({
    where: { gameId, gamesPlayed: { gt: 0 } },
    include: { user: { select: userSummarySelect } },
    orderBy: [{ wins: 'desc' }, { gamesPlayed: 'asc' }, { bestWinStreak: 'desc' }, { lastPlayedAt: 'asc' }],
    take: limit,
  });
  return {
    gameId,
    entries: rows.map((r, index) => ({
      rank: index + 1,
      user: toUserSummary(r.user),
      gamesPlayed: r.gamesPlayed,
      wins: r.wins,
      winRate: winRate(r.wins, r.gamesPlayed),
      bestWinStreak: r.bestWinStreak,
    })),
  };
}

export function leaderboardRoutes(): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/:gameId', async (req, res) => {
    const { limit } = validate(LimitQuerySchema, req.query);
    res.json(await getLeaderboard(req.params.gameId!, limit));
  });
  return router;
}
