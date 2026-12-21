import { ErrorCodes, type HistoryDetailDto, type HistoryEntryDto } from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { Errors } from '../../shared/errors/app-error';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';

export const historyService = {
  async list(userId: string, options: { gameId?: string; limit: number; before?: string }): Promise<HistoryEntryDto[]> {
    const results = await prisma.gameResult.findMany({
      where: {
        userId,
        ...(options.gameId ? { gameId: options.gameId } : {}),
        ...(options.before ? { createdAt: { lt: new Date(options.before) } } : {}),
      },
      include: { session: { include: { history: true } } },
      orderBy: { createdAt: 'desc' },
      take: options.limit,
    });
    const winnerIds = [...new Set(results.flatMap((r) => r.session.history?.winnerIds ?? []))];
    const winners = await prisma.user.findMany({ where: { id: { in: winnerIds } }, select: userSummarySelect });
    const byId = new Map(winners.map((w) => [w.id, toUserSummary(w)]));

    return results
      .filter((r) => r.session.history)
      .map((r) => {
        const history = r.session.history!;
        return {
          sessionId: r.sessionId,
          gameId: r.gameId,
          endedAt: history.endedAt.toISOString(),
          durationMs: history.durationMs,
          playerCount: history.playerCount,
          placement: r.placement,
          outcome: r.outcome,
          score: r.score,
          winners: history.winnerIds.map((id) => byId.get(id)).filter((u) => u !== undefined),
        };
      });
  },

  async detail(userId: string, sessionId: string): Promise<HistoryDetailDto> {
    const history = await prisma.gameHistory.findUnique({
      where: { sessionId },
      include: {
        session: {
          include: {
            players: { select: { userId: true } },
            results: { include: { user: { select: userSummarySelect } }, orderBy: { placement: 'asc' } },
          },
        },
      },
    });
    if (!history) throw Errors.notFound('Match');
    if (!history.session.players.some((p) => p.userId === userId)) {
      throw Errors.forbidden('You did not play in this match', ErrorCodes.NOT_A_PARTICIPANT);
    }
    return {
      sessionId,
      roomId: history.roomId,
      gameId: history.gameId,
      gameVersion: history.gameVersion,
      endReason: history.endReason,
      startedAt: history.startedAt.toISOString(),
      endedAt: history.endedAt.toISOString(),
      durationMs: history.durationMs,
      standings: history.session.results.map((r) => ({
        user: toUserSummary(r.user),
        placement: r.placement,
        outcome: r.outcome,
        score: r.score,
        stats: r.stats as Record<string, unknown>,
      })),
      summary: history.summary as Record<string, unknown>,
    };
  },
};
