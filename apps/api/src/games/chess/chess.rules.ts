import { CHESS_CASUAL_MOVE_MS, CHESS_FIRST_MOVE_MS, type ChessColour, type ChessConfig } from '@bitlobby/contracts/games/chess';
import type { PlayerStanding } from '@bitlobby/game-sdk';
import { Chess } from 'chess.js';
import type { ChessPlayer, ChessState } from './chess.types';

/** The position after every move so far. Throws if a stored move is illegal. */
export function replay(state: Pick<ChessState, 'moves'>): Chess {
  const board = new Chess();
  for (const m of state.moves) board.move({ from: m.from, to: m.to, promotion: m.promotion ?? undefined });
  return board;
}

export const turnOf = (state: ChessState): ChessColour => (state.moves.length % 2 === 0 ? 'w' : 'b');
export const playerOf = (state: ChessState, colour: ChessColour): ChessPlayer => state.players.find((p) => p.colour === colour)!;
export const opponentOf = (state: ChessState, playerId: string): ChessPlayer => state.players.find((p) => p.id !== playerId)!;
/** Both sides have moved, so the clocks run (before that the abort timer does). */
export const clockRunning = (state: ChessState): boolean => state.moves.length >= 2;

/** When the side to move flags (or, before both first moves, when the game aborts). */
export function deadlineOf(state: ChessState): number | null {
  if (state.phase !== 'PLAYING') return null;
  if (!clockRunning(state)) return state.turnStartedAt + CHESS_FIRST_MOVE_MS;
  if (state.clocks) return state.turnStartedAt + state.clocks[turnOf(state)];
  return state.turnStartedAt + CHESS_CASUAL_MOVE_MS;
}

/** Whether the host plays white in this match. The choice applies to the first game; rematches swap. */
export function hostPlaysWhite(config: ChessConfig, playerIds: readonly string[], matchNumber: number): boolean {
  const firstGame = Math.max(1, matchNumber) % 2 === 1;
  if (config.colour === 'white') return firstGame;
  if (config.colour === 'black') return !firstGame;
  // "Random": a coin fixed for this pair of players, so every rematch can swap it.
  let hash = 0;
  for (const ch of [...playerIds].sort().join('|')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (hash % 2 === 0) === firstGame;
}

/** FIDE: a side with a lone king, or king and one minor piece, can never mate. */
export function canMate(board: Chess, colour: ChessColour): boolean {
  const pieces = board.board().flat().filter((sq) => sq && sq.color === colour && sq.type !== 'k');
  return !(pieces.length === 0 || (pieces.length === 1 && (pieces[0]!.type === 'n' || pieces[0]!.type === 'b')));
}

export function pgnResult(state: ChessState): '1-0' | '0-1' | '1/2-1/2' | '*' {
  if (state.phase !== 'FINISHED' || state.finishReason === 'ABORTED') return '*';
  const winner = state.winnerIds[0];
  if (!winner) return '1/2-1/2';
  return state.players.find((p) => p.id === winner)!.colour === 'w' ? '1-0' : '0-1';
}

/** A PGN of the game, for history and download. */
export function toPgn(state: ChessState): string {
  const date = new Date(state.startedAt).toISOString().slice(0, 10).replace(/-/g, '.');
  const result = pgnResult(state);
  const headers = [
    ['Event', 'PlayBits casual game'],
    ['Site', 'PlayBits'],
    ['Date', date],
    ['White', playerOf(state, 'w').displayName],
    ['Black', playerOf(state, 'b').displayName],
    ['Result', result],
    ['TimeControl', state.config.timeControl === 'none' ? '-' : state.config.timeControl],
  ];
  const moves = state.moves.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m.san}` : m.san)).join(' ');
  return `${headers.map(([k, v]) => `[${k} "${v!.replace(/"/g, "'")}"]`).join('\n')}\n\n${moves}${moves ? ' ' : ''}${result}\n`;
}

export function rankStandings(state: ChessState): PlayerStanding[] {
  if (state.finishReason === 'ABORTED') return [];
  const winner = state.winnerIds[0];
  return state.players.map((p) => ({
    playerId: p.id,
    placement: !winner || p.id === winner ? 1 : 2,
    outcome: !winner ? 'DRAW' : p.id === winner ? 'WIN' : p.status === 'FORFEITED' ? 'FORFEIT' : 'LOSS',
    score: 0,
    stats: { colour: p.colour === 'w' ? 'white' : 'black', moves: state.moves.filter((_, i) => (i % 2 === 0 ? 'w' : 'b') === p.colour).length },
  }));
}
