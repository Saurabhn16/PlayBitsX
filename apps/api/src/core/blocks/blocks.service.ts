import { ErrorCodes, PlatformEvents, type UserSummary } from '@bitlobby/contracts';
import { prisma, withTransaction } from '../../infrastructure/database/prisma';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { Errors } from '../../shared/errors/app-error';
import { platformEvents } from '../events/platform-events';
import { pairKey } from '../../shared/utilities/pair-key';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';

/**
 * Blocking ends a friendship and stops all contact in both directions. The
 * blocked person is never told; contact attempts fail with a neutral message.
 */
export const blocksService = {
  async list(userId: string): Promise<UserSummary[]> {
    const rows = await prisma.userBlock.findMany({
      where: { blockerId: userId },
      include: { blocked: { select: userSummarySelect } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => toUserSummary(r.blocked));
  },

  async block(userId: string, targetId: string): Promise<void> {
    if (userId === targetId) throw Errors.validation('You cannot block yourself');
    if (!(await prisma.user.count({ where: { id: targetId } }))) throw Errors.notFound('Player');
    const removed = await withTransaction(async (tx) => {
      await tx.userBlock.upsert({
        where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } },
        create: { blockerId: userId, blockedId: targetId },
        update: {},
      });
      return tx.friendship.deleteMany({ where: { pairKey: pairKey(userId, targetId) } });
    });
    if (removed.count > 0) {
      socketGateway.toUser(targetId, PlatformEvents.friend.removed, { userId });
      socketGateway.toUser(userId, PlatformEvents.friend.removed, { userId: targetId });
    }
    platformEvents.emit('user.blocked', { blockerId: userId, blockedId: targetId });
  },

  async unblock(userId: string, targetId: string): Promise<void> {
    await prisma.userBlock.deleteMany({ where: { blockerId: userId, blockedId: targetId } });
  },

  async existsBetween(a: string, b: string): Promise<boolean> {
    const count = await prisma.userBlock.count({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
    });
    return count > 0;
  },

  /** Which of `userIds` this user has blocked. */
  async blockedAmong(userId: string, userIds: readonly string[]): Promise<string[]> {
    const rows = await prisma.userBlock.findMany({
      where: { blockerId: userId, blockedId: { in: [...userIds] } },
      select: { blockedId: true },
    });
    return rows.map((r) => r.blockedId);
  },

  async assertNoneBetween(a: string, b: string): Promise<void> {
    if (await this.existsBetween(a, b)) throw Errors.forbidden("You can't contact this player", ErrorCodes.BLOCKED);
  },
};
