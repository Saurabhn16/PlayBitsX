import { boxCount, boxEdges, boxesOfLine, lineCount } from '@bitlobby/contracts/games/squares';
import type { PlayerStanding } from '@bitlobby/game-sdk';
import type { SquaresMoveRecord, SquaresPlayer, SquaresState } from './squares.types';

/** Per line id: who drew it, or null. */
export function lineOwners(gridSize: number, moves: readonly SquaresMoveRecord[]): (string | null)[] {
  const owners: (string | null)[] = Array(lineCount(gridSize)).fill(null);
  for (const m of moves) owners[m.line] = m.playerId;
  return owners;
}

/** Per box id: who completed it, or null. */
export function boxOwners(gridSize: number, moves: readonly SquaresMoveRecord[]): (string | null)[] {
  const owners: (string | null)[] = Array(boxCount(gridSize)).fill(null);
  for (const m of moves) for (const b of m.boxes) owners[b] = m.playerId;
  return owners;
}

/** Boxes that drawing `line` would complete, given the lines already drawn. */
export function boxesCompletedBy(gridSize: number, drawn: ReadonlySet<number>, line: number): number[] {
  return boxesOfLine(gridSize, line).filter((box) => boxEdges(gridSize, box).every((edge) => edge === line || drawn.has(edge)));
}

export function drawnLines(state: SquaresState): Set<number> {
  return new Set(state.moves.map((m) => m.line));
}

export function openLines(state: SquaresState): number[] {
  const drawn = drawnLines(state);
  return Array.from({ length: lineCount(state.gridSize) }, (_, i) => i).filter((l) => !drawn.has(l));
}

/**
 * Lines that neither complete a box nor leave one with three sides (which would
 * hand the next player a box). The timeout move picks from these when it can.
 */
export function safeLines(state: SquaresState): number[] {
  const drawn = drawnLines(state);
  return openLines(state).filter((line) =>
    boxesOfLine(state.gridSize, line).every((box) => boxEdges(state.gridSize, box).filter((e) => e === line || drawn.has(e)).length < 3),
  );
}

export function boxesOf(state: SquaresState, playerId: string): number {
  return state.moves.filter((m) => m.playerId === playerId).reduce((sum, m) => sum + m.boxes.length, 0);
}

export function activePlayers(state: SquaresState): SquaresPlayer[] {
  return state.players.filter((p) => p.status === 'ACTIVE');
}

/** Next ACTIVE player strictly after `from`, wrapping around; -1 if none. */
export function nextActiveIndex(players: readonly SquaresPlayer[], from: number): number {
  for (let step = 1; step <= players.length; step++) {
    const index = (from + step) % players.length;
    if (players[index]!.status === 'ACTIVE') return index;
  }
  return -1;
}

export function currentPlayer(state: SquaresState): SquaresPlayer | null {
  if (state.phase !== 'PLAYING') return null;
  return state.players[state.turnIndex] ?? null;
}

/** Active players with the most boxes (ties share the win). */
export function findWinners(state: SquaresState): string[] {
  const active = activePlayers(state);
  const best = Math.max(...active.map((p) => boxesOf(state, p.id)));
  return active.filter((p) => boxesOf(state, p.id) === best).map((p) => p.id);
}

/** Standings: active players by boxes (ties share a placement), forfeited players last. */
export function rankStandings(state: SquaresState): PlayerStanding[] {
  const winners = new Set(state.winnerIds);
  const active = activePlayers(state);
  const stats = (p: SquaresPlayer) => {
    const mine = state.moves.filter((m) => m.playerId === p.id);
    return {
      boxes: boxesOf(state, p.id),
      lines: mine.length,
      autoMoves: mine.filter((m) => m.auto).length,
      longestChain: longestChain(state, p.id),
    };
  };
  const standings: PlayerStanding[] = active.map((p) => ({
    playerId: p.id,
    placement: 1 + active.filter((o) => boxesOf(state, o.id) > boxesOf(state, p.id)).length,
    outcome: winners.has(p.id) ? 'WIN' : 'LOSS',
    score: boxesOf(state, p.id),
    stats: stats(p),
  }));
  for (const p of state.players.filter((x) => x.status === 'FORFEITED')) {
    standings.push({ playerId: p.id, placement: active.length + 1, outcome: 'FORFEIT', score: boxesOf(state, p.id), stats: stats(p) });
  }
  return standings.sort((a, b) => a.placement - b.placement);
}

/** Most boxes a player completed in one turn. */
export function longestChain(state: SquaresState, playerId: string): number {
  let best = 0;
  let run = 0;
  for (const m of state.moves) {
    if (m.playerId !== playerId) {
      run = 0;
      continue;
    }
    run = m.boxes.length > 0 ? run + m.boxes.length : 0;
    best = Math.max(best, run);
  }
  return best;
}
