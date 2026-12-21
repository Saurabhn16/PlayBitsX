import type { HeadToHeadDto, UserSummary } from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';

/** The player this user has finished the most matches with (latest match breaks ties). */
export async function favouriteOpponent(userId: string): Promise<{ user: UserSummary; matches: number } | null> {
  const rows = await prisma.$queryRaw<{ userId: string; matches: number }[]>`
    SELECT o."userId", COUNT(*)::int AS "matches"
    FROM "GameResult" me
    JOIN "GameResult" o ON o."sessionId" = me."sessionId" AND o."userId" <> me."userId"
    WHERE me."userId" = ${userId}
    GROUP BY o."userId"
    ORDER BY "matches" DESC, MAX(o."createdAt") DESC
    LIMIT 1`;
  const top = rows[0];
  if (!top) return null;
  const user = await prisma.user.findUnique({ where: { id: top.userId }, select: userSummarySelect });
  return user ? { user: toUserSummary(user), matches: top.matches } : null;
}

/** Finished matches the two players shared, and how many each won (shared wins count for both). */
export async function headToHead(viewerId: string, otherId: string): Promise<HeadToHeadDto> {
  const rows = await prisma.$queryRaw<HeadToHeadDto[]>`
    SELECT COUNT(*)::int AS "matches",
           (COUNT(*) FILTER (WHERE a."outcome" = 'WIN'))::int AS "viewerWins",
           (COUNT(*) FILTER (WHERE b."outcome" = 'WIN'))::int AS "theirWins"
    FROM "GameResult" a
    JOIN "GameResult" b ON b."sessionId" = a."sessionId"
    WHERE a."userId" = ${viewerId} AND b."userId" = ${otherId}`;
  return rows[0] ?? { matches: 0, viewerWins: 0, theirWins: 0 };
}
