import { LUDO_DEFAULT_CONFIG, type LudoConfig } from '@bitlobby/contracts/games/ludo';
import type { GameActor, GameContext } from '@bitlobby/game-sdk';
import { ludoEngine } from '../ludo.engine';
import type { LudoAction, LudoState } from '../ludo.types';

export const T0 = 1_700_000_000_000;
/** A die that rolls the given values in order (then keeps rolling the last one). */
export function dice(...values: number[]): () => number {
  let i = 0;
  return () => (values[Math.min(i++, values.length - 1)]! - 1) / 6 + 0.01;
}
export const ctxAt = (now: number, random: () => number = dice(1)): GameContext => ({ now, random });
export const player = (playerId: string): GameActor => ({ kind: 'player', playerId });
export const system: GameActor = { kind: 'system' };

export function newGame(playerCount: number, options: { config?: Partial<LudoConfig>; matchNumber?: number } = {}) {
  const ids = Array.from({ length: playerCount }, (_, i) => `p${i + 1}`);
  const state = ludoEngine.initialize(
    {
      sessionId: 's1',
      hostId: 'p1',
      players: ids.map((id, seat) => ({ id, seat, displayName: id.toUpperCase() })),
      config: { ...LUDO_DEFAULT_CONFIG, ...options.config },
      matchNumber: options.matchNumber ?? 1,
    },
    ctxAt(T0),
  );
  return { state, ids };
}

/** Puts tokens where a test needs them. */
export function withTokens(state: LudoState, tokens: Record<string, number[]>): LudoState {
  return { ...state, players: state.players.map((p) => (tokens[p.id] ? { ...p, tokens: tokens[p.id]! } : p)) };
}

/** Validates then applies, throwing with the rule code on rejection. */
export function act(state: LudoState, action: LudoAction, actor: GameActor, ctx: GameContext = ctxAt(T0)) {
  const validation = ludoEngine.validateAction(state, action, actor, ctx);
  if (!validation.ok) throw new Error(validation.code);
  return ludoEngine.processAction(state, action, actor, ctx);
}

const current = (state: LudoState) => state.players[state.turnIndex]!.id;

/** The current player rolls `value`. */
export const roll = (state: LudoState, value: number, now = T0) => act(state, { type: 'ROLL' }, player(current(state)), ctxAt(now, dice(value)));
/** The current player moves `token`. */
export const move = (state: LudoState, token: number, now = T0) => act(state, { type: 'MOVE', token }, player(current(state)), ctxAt(now));
