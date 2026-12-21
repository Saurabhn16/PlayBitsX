import { LUDO_HOME, LUDO_SAFE_SQUARES, ludoTarget, trackSquare, type LudoCapture } from '@bitlobby/contracts/games/ludo';
import type { PlayerStanding } from '@bitlobby/game-sdk';
import type { LudoPlayer, LudoState } from './ludo.types';

export const currentPlayer = (state: LudoState): LudoPlayer | null =>
  state.phase === 'PLAYING' ? (state.players[state.turnIndex] ?? null) : null;

/** Players still racing (not finished, not forfeited). */
export const inPlay = (state: LudoState): LudoPlayer[] => state.players.filter((p) => p.status === 'ACTIVE');

export function nextActiveIndex(players: readonly LudoPlayer[], from: number): number {
  for (let step = 1; step <= players.length; step++) {
    const index = (from + step) % players.length;
    if (players[index]!.status === 'ACTIVE') return index;
  }
  return from;
}

export const tokensHome = (p: LudoPlayer): number => p.tokens.filter((t) => t === LUDO_HOME).length;

/** Tokens that `roll` lets this player move. */
export function legalTokens(state: LudoState, player: LudoPlayer, roll: number): number[] {
  return player.tokens.flatMap((progress, token) => (ludoTarget(progress, roll, state.config.overshootBounces) === null ? [] : [token]));
}

/** True when every legal token stands on the same square, so there is really only one choice. */
export function onlyOneChoice(player: LudoPlayer, legal: readonly number[]): boolean {
  return legal.length > 0 && new Set(legal.map((t) => player.tokens[t])).size === 1;
}

/** The legal token furthest along (used when the server plays for an absent player). */
export function mostAdvanced(player: LudoPlayer, legal: readonly number[]): number {
  return legal.reduce((best, t) => (player.tokens[t]! > player.tokens[best]! ? t : best), legal[0]!);
}

/** Opponent tokens a token of `mover` captures by landing on `progress`. */
export function capturesAt(state: LudoState, mover: LudoPlayer, progress: number): LudoCapture[] {
  const square = trackSquare(mover.colour, progress);
  if (square === null || LUDO_SAFE_SQUARES.includes(square)) return [];
  return state.players
    .filter((p) => p.id !== mover.id && p.status === 'ACTIVE')
    .flatMap((p) => p.tokens.flatMap((t, token) => (trackSquare(p.colour, t) === square ? [{ playerId: p.id, token, from: t }] : [])));
}

/** Sum of token progress (base counts as 0); ranks players who did not finish. */
export const progressOf = (p: LudoPlayer): number => p.tokens.reduce((sum, t) => sum + t + 1, 0);

export function rankStandings(state: LudoState): PlayerStanding[] {
  const winners = new Set(state.winnerIds);
  const stats = (p: LudoPlayer) => {
    const mine = state.moves.filter((m) => m.playerId === p.id);
    return {
      tokensHome: tokensHome(p),
      captures: p.captures,
      rolls: mine.length,
      sixes: mine.filter((m) => m.roll === 6).length,
      timeouts: mine.filter((m) => m.kind === 'TIMEOUT').length,
    };
  };
  const standing = (p: LudoPlayer, placement: number): PlayerStanding => ({
    playerId: p.id,
    placement,
    outcome: winners.has(p.id) ? 'WIN' : p.status === 'FORFEITED' ? 'FORFEIT' : 'LOSS',
    score: p.captures,
    stats: stats(p),
  });

  const byId = new Map(state.players.map((p) => [p.id, p]));
  const finished = state.finishOrder.map((id, i) => standing(byId.get(id)!, i + 1));
  const racing = state.players.filter((p) => p.status === 'ACTIVE');
  const unfinished = racing.map((p) =>
    standing(p, finished.length + 1 + racing.filter((o) => progressOf(o) > progressOf(p)).length),
  );
  const forfeited = state.players
    .filter((p) => p.status === 'FORFEITED')
    .map((p) => standing(p, finished.length + racing.length + 1));
  return [...finished, ...unfinished, ...forfeited].sort((a, b) => a.placement - b.placement);
}
