import { lineCount, SQUARES_MAX_GRID, SQUARES_MIN_GRID, SquaresConfigSchema } from '@bitlobby/contracts/games/squares';
import type { ActionValidation, GameActor, GameContext } from '@bitlobby/game-sdk';
import { z } from 'zod';
import { currentPlayer, drawnLines } from './squares.rules';
import { DEADLINE_GRACE_MS, SQUARES_STATE_SCHEMA_VERSION, type SquaresAction, type SquaresState } from './squares.types';

const ok: ActionValidation = { ok: true };
const fail = (code: string, message: string): ActionValidation => ({ ok: false, code, message });

/** Rule checks for every Connect Square action. Returns a code instead of throwing. */
export function validateSquaresAction(state: SquaresState, action: SquaresAction, actor: GameActor, ctx: GameContext): ActionValidation {
  if (state.phase === 'FINISHED') return fail('GAME_FINISHED', 'The game is over');

  const isSystemAction = action.type === 'TURN_TIMEOUT';
  if (isSystemAction !== (actor.kind === 'system')) return fail('FORBIDDEN_ACTION', 'Action not allowed');
  if (isSystemAction) {
    if (state.turnDeadlineAt === null || ctx.now < state.turnDeadlineAt - DEADLINE_GRACE_MS) {
      return fail('DEADLINE_NOT_REACHED', 'Deadline not reached yet');
    }
    return ok;
  }

  const playerId = actor.kind === 'player' ? actor.playerId : '';
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_A_PLAYER', 'You are not in this game');
  if (player.status !== 'ACTIVE') return fail('PLAYER_FORFEITED', 'You have left this game');
  if (currentPlayer(state)?.id !== playerId) return fail('NOT_YOUR_TURN', 'Wait for your turn');

  const { line } = action;
  if (!Number.isInteger(line) || line < 0 || line >= lineCount(state.gridSize)) return fail('INVALID_LINE', 'That line is not on the board');
  if (drawnLines(state).has(line)) return fail('LINE_TAKEN', 'That line is already drawn');
  return ok;
}

// ── Snapshot validation (restoreState) ─────────────────────────────
export const SquaresStateSnapshotSchema = z
  .object({
    schemaVersion: z.literal(SQUARES_STATE_SCHEMA_VERSION),
    phase: z.enum(['PLAYING', 'FINISHED']),
    config: SquaresConfigSchema,
    gridSize: z.number().int().min(SQUARES_MIN_GRID).max(SQUARES_MAX_GRID),
    players: z
      .array(
        z.object({
          id: z.string().min(1),
          seat: z.number().int().nonnegative(),
          status: z.enum(['ACTIVE', 'FORFEITED']),
          consecutiveTimeouts: z.number().int().nonnegative(),
        }),
      )
      .min(1),
    turnIndex: z.number().int().nonnegative(),
    moves: z.array(
      z.object({
        line: z.number().int().nonnegative(),
        playerId: z.string().min(1),
        boxes: z.array(z.number().int().nonnegative()),
        auto: z.boolean(),
        at: z.number(),
      }),
    ),
    chain: z.number().int().nonnegative(),
    turnDeadlineAt: z.number().nullable(),
    startedAt: z.number(),
    finishedAt: z.number().nullable(),
    winnerIds: z.array(z.string()),
    finishReason: z.enum(['BOARD_COMPLETE', 'LAST_PLAYER_STANDING']).nullable(),
  })
  .superRefine((s, ctx) => {
    if (s.turnIndex >= s.players.length) ctx.addIssue({ code: 'custom', message: 'turnIndex out of range' });
    const lines = s.moves.map((m) => m.line);
    if (new Set(lines).size !== lines.length) ctx.addIssue({ code: 'custom', message: 'duplicate line' });
    if (lines.some((l) => l >= lineCount(s.gridSize))) ctx.addIssue({ code: 'custom', message: 'line out of range' });
  });
