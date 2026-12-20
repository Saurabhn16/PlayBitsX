import { prisma } from '../../infrastructure/database/prisma';
import { logger } from '../../core/logging/logger';

export interface StateVersionResult {
  currentVersion: number;
  expectedVersion: number;
  isStale: boolean;
}

export class StateVersionService {
  async getCurrentVersion(sessionId: string): Promise<number> {
    const session = await prisma.gameSession.findUnique({
      where: { id: sessionId },
      select: { stateVersion: true },
    });
    if (!session) {
      throw new Error('Session not found');
    }
    return session.stateVersion;
  }

  async validateVersion(
    sessionId: string,
    expectedVersion: number
  ): Promise<StateVersionResult> {
    const currentVersion = await this.getCurrentVersion(sessionId);
    const isStale = expectedVersion !== currentVersion;

    if (isStale) {
      logger.warn('State version mismatch', {
        sessionId,
        expectedVersion,
        currentVersion,
      });
    }

    return {
      currentVersion,
      expectedVersion,
      isStale,
    };
  }

  async incrementVersion(sessionId: string): Promise<number> {
    const session = await prisma.gameSession.update({
      where: { id: sessionId },
      data: {
        stateVersion: { increment: 1 },
      },
      select: { stateVersion: true },
    });
    return session.stateVersion;
  }
}

export const stateVersionService = new StateVersionService();
