import { SQUARES_DEFAULT_CONFIG, type SquaresConfig } from '@bitlobby/contracts/games/squares';
import type { GameActor, GameContext } from '@bitlobby/game-sdk';
import { squaresEngine } from '../squares.engine';
import type { SquaresAction, SquaresState } from '../squares.types';

/** Deterministic PRNG (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const T0 = 1_700_000_000_000;
export const ctxAt = (now: number, random: () => number = seeded(1)): GameContext => ({ now, random });
export const player = (playerId: string): GameActor => ({ kind: 'player', playerId });
export const system: GameActor = { kind: 'system' };

export function newGame(playerCount: number, options: { config?: Partial<SquaresConfig>; matchNumber?: number } = {}) {
  const ids = Array.from({ length: playerCount }, (_, i) => `p${i + 1}`);
  const state = squaresEngine.initialize(
    {
      sessionId: 's1',
      hostId: 'p1',
      players: ids.map((id, seat) => ({ id, seat, displayName: id.toUpperCase() })),
      config: { ...SQUARES_DEFAULT_CONFIG, ...options.config },
      matchNumber: options.matchNumber ?? 1,
    },
    ctxAt(T0),
  );
  return { state, ids };
}

/** Validates then applies, throwing with the rule code on rejection. */
export function act(state: SquaresState, action: SquaresAction, actor: GameActor, ctx: GameContext = ctxAt(T0)) {
  const validation = squaresEngine.validateAction(state, action, actor, ctx);
  if (!validation.ok) throw new Error(validation.code);
  return squaresEngine.processAction(state, action, actor, ctx);
}

/** The current player draws `line`. */
export function draw(state: SquaresState, line: number, now = T0) {
  return act(state, { type: 'DRAW_LINE', line }, player(state.players[state.turnIndex]!.id), ctxAt(now));
}
