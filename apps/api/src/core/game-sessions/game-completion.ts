import type { GameResults } from '@bitlobby/game-sdk';
import type { DbTransaction } from '../../infrastructure/database/prisma';

export interface CompletedSession {
  id: string;
  roomId: string;
  gameId: string;
  gameVersion: string;
  startedAt: Date;
}

/**
 * Persists the platform side of a finished match inside the action's
 * transaction: per-player results, the history record, leaderboard stats,
 * and returns the room to its lobby for a rematch.
 */
export async function recordCompletion(
  tx: DbTransaction,
  session: CompletedSession,
  participantIds: readonly string[],
  results: GameResults,
  endedAt: Date,
): Promise<void> {
  const participants = new Set(participantIds);
  for (const standing of results.standings) {
    if (!participants.has(standing.playerId)) {
      throw new Error(`Engine "${session.gameId}" returned a standing for non-participant ${standing.playerId}`);
    }
  }

  await tx.gameResult.createMany({
    data: results.standings.map((s) => ({
      sessionId: session.id,
      userId: s.playerId,
      gameId: session.gameId,
      placement: s.placement,
      outcome: s.outcome,
      score: s.score,
      stats: { ...(s.stats ?? {}) },
    })),
  });

  await tx.gameHistory.create({
    data: {
      sessionId: session.id,
      roomId: session.roomId,
      gameId: session.gameId,
      gameVersion: session.gameVersion,
      playerCount: results.standings.length,
      winnerIds: results.standings.filter((s) => s.outcome === 'WIN').map((s) => s.playerId),
      endReason: results.endReason,
      durationMs: Math.max(0, endedAt.getTime() - session.startedAt.getTime()),
      summary: JSON.parse(JSON.stringify(results.summary)),
      startedAt: session.startedAt,
      endedAt,
    },
  });

  for (const s of results.standings) {
    const key = { userId: s.playerId, gameId: session.gameId };
    const existing = await tx.playerGameStats.findUnique({ where: { userId_gameId: key } });
    const won = s.outcome === 'WIN';
    const streak = won ? (existing?.currentWinStreak ?? 0) + 1 : 0;
    const counters = {
      wins: won ? 1 : 0,
      losses: s.outcome === 'LOSS' ? 1 : 0,
      draws: s.outcome === 'DRAW' ? 1 : 0,
      forfeits: s.outcome === 'FORFEIT' ? 1 : 0,
    };
    await tx.playerGameStats.upsert({
      where: { userId_gameId: key },
      create: {
        ...key,
        gamesPlayed: 1,
        ...counters,
        totalScore: s.score,
        currentWinStreak: streak,
        bestWinStreak: streak,
        bestScore: s.score,
        lastPlayedAt: endedAt,
      },
      update: {
        gamesPlayed: { increment: 1 },
        wins: { increment: counters.wins },
        losses: { increment: counters.losses },
        draws: { increment: counters.draws },
        forfeits: { increment: counters.forfeits },
        totalScore: { increment: s.score },
        currentWinStreak: streak,
        bestWinStreak: Math.max(existing?.bestWinStreak ?? 0, streak),
        bestScore: Math.max(existing?.bestScore ?? 0, s.score),
        lastPlayedAt: endedAt,
      },
    });
  }

  await tx.gameRoom.updateMany({ where: { id: session.roomId, status: 'IN_GAME' }, data: { status: 'LOBBY' } });
  await tx.roomMember.updateMany({ where: { roomId: session.roomId }, data: { isReady: false } });
}
