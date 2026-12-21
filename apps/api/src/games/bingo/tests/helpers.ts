import { BINGO_DEFAULT_CONFIG, type BingoConfig } from '@bitlobby/contracts/games/bingo';
import type { GameActor, GameContext } from '@bitlobby/game-sdk';
import { bingoEngine } from '../bingo.engine';
import type { BingoAction, BingoState } from '../bingo.types';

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

export class Clock {
  constructor(public now = 1_700_000_000_000) {}
  ctx(random: () => number): GameContext {
    return { now: this.now, random };
  }
}

export const player = (playerId: string): GameActor => ({ kind: 'player', playerId });
export const system: GameActor = { kind: 'system' };

export function newGame(playerCount: number, options: { seed?: number; config?: Partial<BingoConfig>; matchNumber?: number } = {}) {
  const random = seeded(options.seed ?? 42);
  const clock = new Clock();
  const ids = Array.from({ length: playerCount }, (_, i) => `p${i + 1}`);
  const state = bingoEngine.initialize(
    {
      sessionId: 's1',
      hostId: 'p1',
      players: ids.map((id, seat) => ({ id, seat, displayName: id.toUpperCase() })),
      config: { ...BINGO_DEFAULT_CONFIG, ...options.config },
      matchNumber: options.matchNumber ?? 1,
    },
    clock.ctx(random),
  );
  return { state, ids, clock, random };
}

/** Validates then applies, throwing with the rule code on rejection. */
export function act(state: BingoState, action: BingoAction, actor: GameActor, ctx: GameContext) {
  const validation = bingoEngine.validateAction(state, action, actor, ctx);
  if (!validation.ok) throw new Error(validation.code);
  return bingoEngine.processAction(state, action, actor, ctx);
}

export function startedGame(playerCount: number, options: Parameters<typeof newGame>[1] = {}) {
  const game = newGame(playerCount, options);
  const { state } = act(game.state, { type: 'START_GAME' }, player('p1'), game.clock.ctx(game.random));
  return { ...game, state };
}
