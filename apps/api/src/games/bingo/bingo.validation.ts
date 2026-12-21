import {
  BINGO_LINES,
  BINGO_MAX_NUMBER,
  BingoConfigSchema,
} from '@bitlobby/contracts/games/bingo';
import type { ActionValidation, GameActor, GameContext } from '@bitlobby/game-sdk';
import { z } from 'zod';
import { isValidBoard } from './board/board';
import { calledSet, currentPlayer } from './bingo.rules';
import {
  BINGO_STATE_SCHEMA_VERSION,
  DEADLINE_GRACE_MS,
  MAX_SHUFFLES,
  type BingoAction,
  type BingoState,
} from './bingo.types';

export { BingoConfigSchema };

const ok: ActionValidation = { ok: true };
const fail = (code: string, message: string): ActionValidation => ({ ok: false, code, message });

/** Rule checks for every Bingo action. Returns a code instead of throwing. */
export function validateBingoAction(
  state: BingoState,
  action: BingoAction,
  actor: GameActor,
  ctx: GameContext,
): ActionValidation {
  if (state.phase === 'FINISHED') return fail('GAME_FINISHED', 'The game is over');

  const isSystemAction = action.type === 'SETUP_TIMEOUT' || action.type === 'TURN_TIMEOUT';
  if (isSystemAction !== (actor.kind === 'system')) return fail('FORBIDDEN_ACTION', 'Action not allowed');

  if (isSystemAction) {
    const expectedPhase = action.type === 'SETUP_TIMEOUT' ? 'SETUP' : 'PLAYING';
    if (state.phase !== expectedPhase) return fail('WRONG_PHASE', `Not in ${expectedPhase.toLowerCase()} phase`);
    if (state.phaseDeadlineAt === null || ctx.now < state.phaseDeadlineAt - DEADLINE_GRACE_MS) {
      return fail('DEADLINE_NOT_REACHED', 'Deadline not reached yet');
    }
    return ok;
  }

  const playerId = actor.kind === 'player' ? actor.playerId : '';
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_A_PLAYER', 'You are not in this game');
  if (player.status !== 'ACTIVE') return fail('PLAYER_FORFEITED', 'You have left this game');

  switch (action.type) {
    case 'SHUFFLE_BOARD':
      if (state.phase !== 'SETUP') return fail('WRONG_PHASE', 'Boards can only be shuffled before the game starts');
      if (player.shuffleCount >= MAX_SHUFFLES) return fail('SHUFFLE_LIMIT_REACHED', 'No shuffles left');
      return ok;
    case 'START_GAME':
      if (state.phase !== 'SETUP') return fail('WRONG_PHASE', 'The game has already started');
      if (state.hostId !== playerId) return fail('NOT_HOST', 'Only the host can start the game');
      return ok;
    case 'CALL_NUMBER': {
      if (state.phase !== 'PLAYING') return fail('WRONG_PHASE', 'The game has not started yet');
      if (currentPlayer(state)?.id !== playerId) return fail('NOT_YOUR_TURN', 'Wait for your turn');
      const n = action.number;
      if (!Number.isInteger(n) || n < 1 || n > BINGO_MAX_NUMBER) {
        return fail('INVALID_NUMBER', `Pick a number from 1 to ${BINGO_MAX_NUMBER}`);
      }
      if (calledSet(state).has(n)) return fail('NUMBER_ALREADY_CALLED', `${n} has already been called`);
      return ok;
    }
  }
}

// ── Snapshot validation (restoreState) ─────────────────────────────
const PlayerSnapshotSchema = z.object({
  id: z.string().min(1),
  seat: z.number().int().nonnegative(),
  status: z.enum(['ACTIVE', 'FORFEITED']),
  board: z.array(z.number().int()).refine(isValidBoard, 'board must be a permutation of 1..25'),
  completedLines: z.array(z.number().int().min(0).max(BINGO_LINES.length - 1)),
  shuffleCount: z.number().int().nonnegative(),
  consecutiveTimeouts: z.number().int().nonnegative(),
});

export const BingoStateSnapshotSchema = z
  .object({
    schemaVersion: z.literal(BINGO_STATE_SCHEMA_VERSION),
    phase: z.enum(['SETUP', 'PLAYING', 'FINISHED']),
    hostId: z.string().min(1),
    config: BingoConfigSchema,
    players: z.array(PlayerSnapshotSchema).min(1),
    turnIndex: z.number().int().nonnegative(),
    calls: z.array(
      z.object({
        number: z.number().int().min(1).max(BINGO_MAX_NUMBER),
        calledBy: z.string().min(1),
        auto: z.boolean(),
        at: z.number(),
      }),
    ),
    phaseDeadlineAt: z.number().nullable(),
    startedPlayingAt: z.number().nullable(),
    finishedAt: z.number().nullable(),
    winnerIds: z.array(z.string()),
    finishReason: z.enum(['LINES_COMPLETED', 'LAST_PLAYER_STANDING']).nullable(),
  })
  .superRefine((s, ctx) => {
    if (s.turnIndex >= s.players.length) ctx.addIssue({ code: 'custom', message: 'turnIndex out of range' });
    if (new Set(s.calls.map((c) => c.number)).size !== s.calls.length) {
      ctx.addIssue({ code: 'custom', message: 'duplicate called number' });
    }
  });
