import { LUDO_BASE, LUDO_HOME, LUDO_TOKENS, LudoConfigSchema } from '@bitlobby/contracts/games/ludo';
import type { ActionValidation, GameActor, GameContext } from '@bitlobby/game-sdk';
import { z } from 'zod';
import { currentPlayer, legalTokens } from './ludo.rules';
import { DEADLINE_GRACE_MS, LUDO_STATE_SCHEMA_VERSION, type LudoAction, type LudoState } from './ludo.types';

const ok: ActionValidation = { ok: true };
const fail = (code: string, message: string): ActionValidation => ({ ok: false, code, message });

/** Rule checks for every Ludo action. Returns a code instead of throwing. */
export function validateLudoAction(state: LudoState, action: LudoAction, actor: GameActor, ctx: GameContext): ActionValidation {
  if (state.phase === 'FINISHED') return fail('GAME_FINISHED', 'The game is over');

  const isSystemAction = action.type === 'TURN_TIMEOUT' || action.type === 'AUTO_MOVE';
  if (isSystemAction !== (actor.kind === 'system')) return fail('FORBIDDEN_ACTION', 'Action not allowed');
  if (action.type === 'TURN_TIMEOUT') {
    if (state.turnDeadlineAt === null || ctx.now < state.turnDeadlineAt - DEADLINE_GRACE_MS) {
      return fail('DEADLINE_NOT_REACHED', 'Deadline not reached yet');
    }
    return ok;
  }
  if (action.type === 'AUTO_MOVE') {
    if (state.turnPhase !== 'MOVE' || state.autoMoveAt === null || ctx.now < state.autoMoveAt - 100) {
      return fail('DEADLINE_NOT_REACHED', 'Deadline not reached yet');
    }
    return ok;
  }

  const playerId = actor.kind === 'player' ? actor.playerId : '';
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_A_PLAYER', 'You are not in this game');
  if (player.status === 'FORFEITED') return fail('PLAYER_FORFEITED', 'You have left this game');
  if (player.status === 'FINISHED') return fail('PLAYER_FINISHED', 'All your tokens are home');
  if (currentPlayer(state)?.id !== playerId) return fail('NOT_YOUR_TURN', 'Wait for your turn');

  if (action.type === 'ROLL') {
    return state.turnPhase === 'ROLL' ? ok : fail('ALREADY_ROLLED', 'Move a token first');
  }
  if (state.turnPhase !== 'MOVE' || state.dice === null) return fail('ROLL_FIRST', 'Roll the die first');
  if (!legalTokens(state, player, state.dice).includes(action.token)) return fail('ILLEGAL_MOVE', 'That token cannot move');
  return ok;
}

// ── Snapshot validation (restoreState) ─────────────────────────────
const progress = z.number().int().min(LUDO_BASE).max(LUDO_HOME);

export const LudoStateSnapshotSchema = z
  .object({
    schemaVersion: z.literal(LUDO_STATE_SCHEMA_VERSION),
    phase: z.enum(['PLAYING', 'FINISHED']),
    turnPhase: z.enum(['ROLL', 'MOVE']),
    config: LudoConfigSchema,
    players: z
      .array(
        z.object({
          id: z.string().min(1),
          seat: z.number().int().nonnegative(),
          colour: z.number().int().min(0).max(3),
          status: z.enum(['ACTIVE', 'FINISHED', 'FORFEITED']),
          tokens: z.array(progress).length(LUDO_TOKENS),
          captures: z.number().int().nonnegative(),
          consecutiveTimeouts: z.number().int().nonnegative(),
          finishedAt: z.number().nullable(),
        }),
      )
      .min(1),
    turnIndex: z.number().int().nonnegative(),
    dice: z.number().int().min(1).max(6).nullable(),
    sixes: z.number().int().nonnegative(),
    autoMoveAt: z.number().nullable(),
    moves: z.array(
      z.object({
        playerId: z.string().min(1),
        roll: z.number().int().min(1).max(6),
        token: z.number().int().min(0).max(LUDO_TOKENS - 1).nullable(),
        from: progress.nullable(),
        to: progress.nullable(),
        captured: z.array(z.object({ playerId: z.string(), token: z.number().int(), from: progress })),
        kind: z.enum(['PLAYER', 'ONLY_MOVE', 'TIMEOUT']),
        noMove: z.enum(['NO_MOVE', 'THREE_SIXES']).nullable(),
        bonus: z.boolean(),
        finished: z.boolean(),
        at: z.number(),
      }),
    ),
    turnDeadlineAt: z.number().nullable(),
    startedAt: z.number(),
    finishedAt: z.number().nullable(),
    finishOrder: z.array(z.string()),
    winnerIds: z.array(z.string()),
    finishReason: z.enum(['ALL_HOME', 'QUICK_GAME', 'LAST_PLAYER_STANDING']).nullable(),
  })
  .superRefine((s, ctx) => {
    if (s.turnIndex >= s.players.length) ctx.addIssue({ code: 'custom', message: 'turnIndex out of range' });
    if (s.turnPhase === 'MOVE' && s.dice === null) ctx.addIssue({ code: 'custom', message: 'MOVE phase without a roll' });
    if (new Set(s.players.map((p) => p.colour)).size !== s.players.length) ctx.addIssue({ code: 'custom', message: 'duplicate colour' });
  });
