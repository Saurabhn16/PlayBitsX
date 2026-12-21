import { BINGO_LINES, BINGO_MAX_NUMBER } from '@bitlobby/contracts/games/bingo';
import type { PlayerStanding } from '@bitlobby/game-sdk';
import type { BingoPlayer, BingoState } from './bingo.types';

/** Line ids whose every cell holds a called number. */
export function completedLineIds(board: readonly number[], called: ReadonlySet<number>): number[] {
  const ids: number[] = [];
  BINGO_LINES.forEach((line, id) => {
    if (line.every((position) => called.has(board[position]!))) ids.push(id);
  });
  return ids;
}

export function calledSet(state: BingoState): Set<number> {
  return new Set(state.calls.map((c) => c.number));
}

export function uncalledNumbers(state: BingoState): number[] {
  const called = calledSet(state);
  return Array.from({ length: BINGO_MAX_NUMBER }, (_, i) => i + 1).filter((n) => !called.has(n));
}

export function activePlayers(state: BingoState): BingoPlayer[] {
  return state.players.filter((p) => p.status === 'ACTIVE');
}

/** Next ACTIVE player strictly after `from`, wrapping around; -1 if none. */
export function nextActiveIndex(players: readonly BingoPlayer[], from: number): number {
  for (let step = 1; step <= players.length; step++) {
    const index = (from + step) % players.length;
    if (players[index]!.status === 'ACTIVE') return index;
  }
  return -1;
}

/** First ACTIVE player at or after `from`; -1 if none. */
export function firstActiveIndexFrom(players: readonly BingoPlayer[], from: number): number {
  return nextActiveIndex(players, from - 1 + players.length);
}

export function currentPlayer(state: BingoState): BingoPlayer | null {
  if (state.phase !== 'PLAYING') return null;
  return state.players[state.turnIndex] ?? null;
}

/** Active players who reached the target. Several can win on the same call. */
export function findWinners(state: BingoState): string[] {
  return activePlayers(state)
    .filter((p) => p.completedLines.length >= state.config.winningLines)
    .map((p) => p.id);
}

/**
 * Standings: winners first (shared 1st place), then remaining active players
 * by completed lines (ties share a placement), forfeited players last.
 */
export function rankStandings(state: BingoState): PlayerStanding[] {
  const winners = new Set(state.winnerIds);
  const active = activePlayers(state);
  const scoreKey = (p: BingoPlayer) => (winners.has(p.id) ? Number.MAX_SAFE_INTEGER : p.completedLines.length);
  const callsBy = (p: BingoPlayer, auto: boolean) => state.calls.filter((c) => c.calledBy === p.id && c.auto === auto).length;
  const stats = (p: BingoPlayer) => ({
    lines: p.completedLines.length,
    numbersCalled: callsBy(p, false),
    autoCalls: callsBy(p, true),
  });

  const standings: PlayerStanding[] = active.map((p) => ({
    playerId: p.id,
    placement: 1 + active.filter((o) => scoreKey(o) > scoreKey(p)).length,
    outcome: winners.has(p.id) ? 'WIN' : 'LOSS',
    score: p.completedLines.length,
    stats: stats(p),
  }));
  for (const p of state.players.filter((x) => x.status === 'FORFEITED')) {
    standings.push({
      playerId: p.id,
      placement: active.length + 1,
      outcome: 'FORFEIT',
      score: p.completedLines.length,
      stats: stats(p),
    });
  }
  return standings.sort((a, b) => a.placement - b.placement);
}
