import type { PlayerGameStatsDto } from '@bitlobby/contracts';
import type { PlayerGameStats } from '@prisma/client';

export function winRate(wins: number, gamesPlayed: number): number {
  return gamesPlayed === 0 ? 0 : Math.round((wins / gamesPlayed) * 1000) / 10;
}

export function toStatsDto(s: PlayerGameStats): PlayerGameStatsDto {
  return {
    gameId: s.gameId,
    gamesPlayed: s.gamesPlayed,
    wins: s.wins,
    losses: s.losses,
    draws: s.draws,
    forfeits: s.forfeits,
    winRate: winRate(s.wins, s.gamesPlayed),
    currentWinStreak: s.currentWinStreak,
    bestWinStreak: s.bestWinStreak,
    bestScore: s.bestScore,
    lastPlayedAt: s.lastPlayedAt?.toISOString() ?? null,
  };
}
