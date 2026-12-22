import type { UserSummary } from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { toUserSummary, userSummarySelect } from './user.mapper';

/**
 * Edit cost tolerated against the start of a username, by query length.
 * A missing or extra letter costs 1 and a wrong letter 2, so swapped letters
 * ("bne" for "ben", cost 2) rank above two wrong letters ("ana", cost 4).
 */
function allowedTypos(length: number): number {
  return length <= 2 ? 0 : length <= 4 ? 2 : 4;
}

/**
 * The players closest to `query`, best first: the exact username, usernames
 * starting with it, usernames containing it, the fewest typos against the
 * start of the username (weighted levenshtein), then display names containing it.
 * Players blocked in either direction are left out.
 */
export async function searchUsers(viewerId: string, query: string, limit = 10): Promise<UserSummary[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT c."id" FROM (
      SELECT "id",
             lower("username") AS u,
             lower("displayName") AS d,
             levenshtein(left(lower("username"), ${q.length}::int), ${q}, 1, 1, 2) AS typos
      FROM "User"
      WHERE "id" <> ${viewerId}
        AND NOT EXISTS (
          SELECT 1 FROM "UserBlock" b
          WHERE (b."blockerId" = ${viewerId} AND b."blockedId" = "User"."id")
             OR (b."blockedId" = ${viewerId} AND b."blockerId" = "User"."id")
        )
    ) c
    WHERE strpos(c.u, ${q}) > 0 OR strpos(c.d, ${q}) > 0 OR c.typos <= ${allowedTypos(q.length)}::int
    ORDER BY (c.u = ${q}) DESC,
             (strpos(c.u, ${q}) = 1) DESC,
             (strpos(c.u, ${q}) > 0) DESC,
             c.typos,
             (strpos(c.d, ${q}) > 0) DESC,
             length(c.u),
             c.u
    LIMIT ${limit}::int`;
  if (rows.length === 0) return [];

  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.id) } }, select: userSummarySelect });
  const byId = new Map(users.map((u) => [u.id, u]));
  return rows.flatMap((r) => {
    const user = byId.get(r.id);
    return user ? [toUserSummary(user)] : [];
  });
}
