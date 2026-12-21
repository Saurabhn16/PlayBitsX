import { CHESS_TIME_CONTROLS, ChessConfigSchema } from '@bitlobby/contracts/games/chess';
import type { ActionValidation, GameActor, GameContext } from '@bitlobby/game-sdk';
import { z } from 'zod';
import { clockRunning, deadlineOf, opponentOf, replay, turnOf } from './chess.rules';
import { CHESS_STATE_SCHEMA_VERSION, type ChessAction, type ChessState } from './chess.types';

const ok: ActionValidation = { ok: true };
const fail = (code: string, message: string): ActionValidation => ({ ok: false, code, message });

/** Rule checks for every chess action. Returns a code instead of throwing. */
export function validateChessAction(state: ChessState, action: ChessAction, actor: GameActor, ctx: GameContext): ActionValidation {
  if (state.phase === 'FINISHED') return fail('GAME_FINISHED', 'The game is over');

  const isSystemAction = action.type === 'FLAG' || action.type === 'ABORT';
  if (isSystemAction !== (actor.kind === 'system')) return fail('FORBIDDEN_ACTION', 'Action not allowed');
  const deadline = deadlineOf(state);
  if (isSystemAction) {
    if (deadline === null || ctx.now < deadline) return fail('DEADLINE_NOT_REACHED', 'Deadline not reached yet');
    if ((action.type === 'ABORT') === clockRunning(state)) return fail('FORBIDDEN_ACTION', 'Action not allowed');
    return ok;
  }

  const playerId = actor.kind === 'player' ? actor.playerId : '';
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_A_PLAYER', 'You are not in this game');
  if (player.status !== 'ACTIVE') return fail('PLAYER_FORFEITED', 'You have left this game');
  const plies = state.moves.length;

  switch (action.type) {
    case 'MOVE': {
      if (turnOf(state) !== player.colour) return fail('NOT_YOUR_TURN', 'Wait for your turn');
      if (deadline !== null && ctx.now > deadline) return fail('OUT_OF_TIME', 'Your time is up');
      try {
        replay(state).move({ from: action.from, to: action.to, promotion: action.promotion });
      } catch {
        return fail('ILLEGAL_MOVE', 'That move is not legal');
      }
      return ok;
    }
    case 'RESIGN':
      return ok;
    case 'OFFER_DRAW':
      if (state.drawOfferBy) return fail('OFFER_PENDING', 'A draw offer is already open');
      if (plies < player.nextDrawOfferAt) return fail('OFFER_TOO_SOON', 'You can offer a draw again in a few moves');
      return ok;
    case 'RESPOND_DRAW':
      return state.drawOfferBy === opponentOf(state, playerId).id ? ok : fail('NO_OFFER', 'There is no draw offer to answer');
    case 'REQUEST_TAKEBACK': {
      if (CHESS_TIME_CONTROLS[state.config.timeControl] !== null) return fail('TAKEBACK_NOT_ALLOWED', 'Takebacks are only for casual games');
      if (state.takebackBy) return fail('OFFER_PENDING', 'A takeback request is already open');
      const myMoves = Math.floor((plies + (player.colour === 'w' ? 1 : 0)) / 2);
      return myMoves > 0 ? ok : fail('NOTHING_TO_TAKE_BACK', 'You have not moved yet');
    }
    case 'RESPOND_TAKEBACK':
      return state.takebackBy === opponentOf(state, playerId).id ? ok : fail('NO_OFFER', 'There is no takeback request to answer');
  }
}

// ── Snapshot validation (restoreState) ─────────────────────────────
export const ChessStateSnapshotSchema = z.object({
  schemaVersion: z.literal(CHESS_STATE_SCHEMA_VERSION),
  phase: z.enum(['PLAYING', 'FINISHED']),
  config: ChessConfigSchema,
  players: z
    .array(
      z.object({
        id: z.string().min(1),
        seat: z.number().int().nonnegative(),
        colour: z.enum(['w', 'b']),
        displayName: z.string(),
        status: z.enum(['ACTIVE', 'FORFEITED']),
        nextDrawOfferAt: z.number().int().nonnegative(),
      }),
    )
    .length(2),
  moves: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      promotion: z.string().nullable(),
      san: z.string(),
      at: z.number(),
    }),
  ),
  clocks: z.object({ w: z.number(), b: z.number() }).nullable(),
  turnStartedAt: z.number(),
  drawOfferBy: z.string().nullable(),
  takebackBy: z.string().nullable(),
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
  winnerIds: z.array(z.string()),
  finishReason: z
    .enum(['CHECKMATE', 'STALEMATE', 'THREEFOLD', 'FIFTY_MOVES', 'INSUFFICIENT_MATERIAL', 'RESIGNATION', 'AGREEMENT', 'TIMEOUT', 'TIMEOUT_DRAW', 'LEFT', 'ABORTED'])
    .nullable(),
});
