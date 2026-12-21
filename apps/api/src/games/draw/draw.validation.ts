import { DrawConfigSchema } from '@bitlobby/contracts/games/draw';
import type { ActionValidation, GameActor, GameContext } from '@bitlobby/game-sdk';
import { z } from 'zod';
import { currentDrawer, nextDeadline } from './draw.rules';
import { DRAW_STATE_SCHEMA_VERSION, type DrawAction, type DrawState } from './draw.types';

const ok: ActionValidation = { ok: true };
const fail = (code: string, message: string): ActionValidation => ({ ok: false, code, message });

/** Rule checks for every Draw & Guess action. Returns a code instead of throwing. */
export function validateDrawAction(state: DrawState, action: DrawAction, actor: GameActor, ctx: GameContext): ActionValidation {
  if (state.phase === 'FINISHED') return fail('GAME_FINISHED', 'The game is over');

  const isSystemAction = action.type === 'ADVANCE' || action.type === 'SAVE_DRAWING';
  if (isSystemAction !== (actor.kind === 'system')) return fail('FORBIDDEN_ACTION', 'Action not allowed');
  if (action.type === 'ADVANCE') {
    const due = nextDeadline(state);
    return due !== null && ctx.now >= due - 100 ? ok : fail('DEADLINE_NOT_REACHED', 'Deadline not reached yet');
  }
  if (action.type === 'SAVE_DRAWING') {
    return state.turns.some((t) => t.turn === action.turn && t.drawing === null) ? ok : fail('NOTHING_TO_SAVE', 'No drawing to save');
  }

  const playerId = actor.kind === 'player' ? actor.playerId : '';
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_A_PLAYER', 'You are not in this game');
  if (player.status !== 'ACTIVE') return fail('PLAYER_FORFEITED', 'You have left this game');

  if (action.type === 'CHOOSE_WORD') {
    if (currentDrawer(state) !== playerId) return fail('NOT_YOUR_TURN', 'It is not your turn to draw');
    if (state.phase !== 'CHOOSING') return fail('WRONG_PHASE', 'The word is already chosen');
    return action.index < state.choices.length ? ok : fail('INVALID_CHOICE', 'Pick one of the three words');
  }
  return ok;
}

// ── Snapshot validation (restoreState) ─────────────────────────────
const drawing = z.object({ items: z.array(z.record(z.string(), z.unknown())) });

export const DrawStateSnapshotSchema = z
  .object({
    schemaVersion: z.literal(DRAW_STATE_SCHEMA_VERSION),
    phase: z.enum(['CHOOSING', 'DRAWING', 'REVEAL', 'FINISHED']),
    config: DrawConfigSchema,
    players: z
      .array(z.object({ id: z.string().min(1), seat: z.number().int().nonnegative(), status: z.enum(['ACTIVE', 'FORFEITED']), score: z.number().int().nonnegative() }))
      .min(1),
    order: z.array(z.string()).min(1),
    turn: z.number().int().nonnegative(),
    choices: z.array(z.object({ word: z.string(), difficulty: z.enum(['easy', 'medium', 'hard']) })),
    word: z.string().nullable(),
    revealed: z.array(z.number().int().nonnegative()),
    phaseEndsAt: z.number().nullable(),
    drawStartedAt: z.number().nullable(),
    guesses: z.array(z.object({ playerId: z.string(), points: z.number().int(), at: z.number() })),
    turnPoints: z.record(z.string(), z.number().int()),
    turns: z.array(
      z.object({
        turn: z.number().int().nonnegative(),
        round: z.number().int().positive(),
        drawerId: z.string(),
        word: z.string(),
        points: z.record(z.string(), z.number().int()),
        drawing: drawing.nullable(),
        reason: z.enum(['ALL_GUESSED', 'TIME_UP', 'DRAWER_LEFT']),
        endedAt: z.number(),
      }),
    ),
    usedWords: z.array(z.string()),
    lastTurnReason: z.enum(['ALL_GUESSED', 'TIME_UP', 'DRAWER_LEFT']).nullable(),
    startedAt: z.number(),
    finishedAt: z.number().nullable(),
    winnerIds: z.array(z.string()),
    finishReason: z.enum(['ROUNDS_COMPLETE', 'NOT_ENOUGH_PLAYERS']).nullable(),
  })
  .superRefine((s, ctx) => {
    if (s.phase === 'DRAWING' && !s.word) ctx.addIssue({ code: 'custom', message: 'drawing without a word' });
  });
