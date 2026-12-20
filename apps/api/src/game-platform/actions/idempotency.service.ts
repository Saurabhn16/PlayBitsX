import { prisma } from '../../infrastructure/database/prisma';
import { logger } from '../../core/logging/logger';

export interface IdempotencyCheckResult {
  isDuplicate: boolean;
  existingActionId?: string;
  existingStateVersion?: number;
}

export class IdempotencyService {
  async checkIdempotencyKey(
    idempotencyKey: string
  ): Promise<IdempotencyCheckResult> {
    const existing = await prisma.gameAction.findUnique({
      where: { idempotencyKey },
      select: {
        id: true,
        stateVersion: true,
        processedAt: true,
      },
    });

    if (existing) {
      logger.warn('Duplicate idempotency key detected', {
        idempotencyKey,
        existingActionId: existing.id,
        existingStateVersion: existing.stateVersion,
      });
      return {
        isDuplicate: true,
        existingActionId: existing.id,
        existingStateVersion: existing.stateVersion,
      };
    }

    return { isDuplicate: false };
  }

  async recordIdempotencyKey(
    idempotencyKey: string,
    sessionId: string,
    userId: string,
    stateVersion: number
  ): Promise<void> {
    await prisma.gameAction.create({
      data: {
        idempotencyKey,
        sessionId,
        userId,
        actionType: 'idempotency_record',
        payload: {},
        stateVersion,
      },
    });
  }

  async cleanupExpiredKeys(olderThanDays: number = 30): Promise<number> {
    const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
    const result = await prisma.gameAction.deleteMany({
      where: {
        processedAt: { lt: cutoff },
        actionType: 'idempotency_record',
      },
    });
    return result.count;
  }
}

export const idempotencyService = new IdempotencyService();
