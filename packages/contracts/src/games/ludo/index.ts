import { z } from 'zod';
import type { GameEventEnvelope, GameStateSync, StandingDto } from '../../platform/dto';

/** Wire contract for Ludo. Owned by the ludo module. */
export const LUDO_GAME_ID = 'ludo';

export const LudoEvents = {
  // client → server
  roll: 'ludo:dice:roll',
  move: 'ludo:token:move',
  // server → client
  diceRolled: 'ludo:dice:rolled',
  moveMade: 'ludo:move:made',
  gameState: 'ludo:game:state',
  gameResult: 'ludo:game:result',
} as const;

// ── Board geometry ─────────────────────────────────────────────────
// A token's progress is relative to its own colour:
//   -1 = in base, 0..50 = on the shared track (0 is the colour's start square),
//   51..55 = its home column, 56 = home.
// Colour c starts on track square 13·c; the track has 52 squares.
export const LUDO_TOKENS = 4;
export const LUDO_TRACK = 52;
export const LUDO_BASE = -1;
export const LUDO_LAST_TRACK = 50;
export const LUDO_HOME = 56;
/** Start squares and star squares, on the shared track. Tokens there cannot be captured. */
export const LUDO_SAFE_SQUARES: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47];

/** Track square (0..51) of a token on the shared track, or null in base, home column or home. */
export function trackSquare(colour: number, progress: number): number | null {
  if (progress < 0 || progress > LUDO_LAST_TRACK) return null;
  return (colour * 13 + progress) % LUDO_TRACK;
}

/** Colours in play: opposite corners for 2 players, otherwise seat order. */
export function ludoColours(players: number): number[] {
  return players === 2 ? [0, 2] : Array.from({ length: players }, (_, i) => i);
}

/** Where a move would take a token, or null if the roll does not allow it. */
export function ludoTarget(progress: number, roll: number, overshootBounces: boolean): number | null {
  if (progress === LUDO_HOME) return null;
  if (progress === LUDO_BASE) return roll === 6 ? 0 : null;
  const target = progress + roll;
  if (target <= LUDO_HOME) return target;
  if (!overshootBounces) return null;
  const bounced = 2 * LUDO_HOME - target;
  return bounced === progress ? null : bounced;
}

// ── Config ─────────────────────────────────────────────────────────
export const LudoConfigSchema = z.object({
  turnTimeLimitSeconds: z.number().int().min(10).max(60).default(30),
  /** The game ends when the first player gets all tokens home. */
  quickGame: z.boolean().default(false),
  /** A third 6 in a row ends the turn with no move. */
  threeSixes: z.boolean().default(true),
  /** Capturing a token gives another roll. */
  captureBonus: z.boolean().default(true),
  /** A roll past home bounces back instead of being wasted. */
  overshootBounces: z.boolean().default(false),
});
export type LudoConfig = z.infer<typeof LudoConfigSchema>;
export const LUDO_DEFAULT_CONFIG: LudoConfig = LudoConfigSchema.parse({});

// ── Action payloads ────────────────────────────────────────────────
export const LudoRollPayloadSchema = z.object({}).strict();
export const LudoMovePayloadSchema = z.object({ token: z.number().int().min(0).max(LUDO_TOKENS - 1) });
export type LudoMovePayload = z.infer<typeof LudoMovePayloadSchema>;

// ── State ──────────────────────────────────────────────────────────
export type LudoPhase = 'PLAYING' | 'FINISHED';
/** ROLL: the current player must roll. MOVE: they rolled and must pick a token. */
export type LudoTurnPhase = 'ROLL' | 'MOVE';
export type LudoPlayerStatus = 'ACTIVE' | 'FINISHED' | 'FORFEITED';
export type LudoFinishReason = 'ALL_HOME' | 'QUICK_GAME' | 'LAST_PLAYER_STANDING';
/** Who made a move: the player, the server playing the only possible move, or the server after a timeout. */
export type LudoMoveKind = 'PLAYER' | 'ONLY_MOVE' | 'TIMEOUT';
/** Why a roll moved nothing. */
export type LudoNoMoveReason = 'NO_MOVE' | 'THREE_SIXES';

export interface LudoCapture {
  playerId: string;
  token: number;
  /** Progress of the captured token before it went back to base. */
  from: number;
}

/** One resolved roll: a token move, or a roll that moved nothing. */
export interface LudoMove {
  sequence: number;
  playerId: string;
  roll: number;
  token: number | null;
  from: number | null;
  to: number | null;
  captured: LudoCapture[];
  kind: LudoMoveKind;
  noMove: LudoNoMoveReason | null;
  /** The player rolls again (a 6 or a capture). */
  bonus: boolean;
  /** This move brought the player's last token home. */
  finished: boolean;
}

export interface LudoPublicPlayer {
  id: string;
  seat: number;
  /** 0 red, 1 green, 2 yellow, 3 blue. Fixes the corner and the start square. */
  colour: number;
  status: LudoPlayerStatus;
  /** Progress of each token (see geometry above). */
  tokens: number[];
  home: number;
  captures: number;
  /** 1-based finishing place, once all tokens are home. */
  place: number | null;
}

export interface LudoPublicState {
  phase: LudoPhase;
  turnPhase: LudoTurnPhase;
  config: LudoConfig;
  players: LudoPublicPlayer[];
  currentPlayerId: string | null;
  /** The roll waiting for a move (MOVE phase). */
  dice: number | null;
  /** Sixes rolled in a row this turn. */
  sixes: number;
  /** Tokens the current player may move with `dice`. */
  legalTokens: number[];
  /** When the server plays the only possible move by itself. */
  autoMoveAt: number | null;
  lastMove: LudoMove | null;
  moveCount: number;
  turnDeadlineAt: number | null;
  startedAt: number;
  finishedAt: number | null;
  finishOrder: string[];
  winnerIds: string[];
  finishReason: LudoFinishReason | null;
}

export interface LudoPrivateState {
  playerId: string;
  status: LudoPlayerStatus;
}

export type LudoStateSync = GameStateSync<LudoPublicState, LudoPrivateState>;

// ── Server → client event payloads ──────────────────────────────────
export interface LudoDiceRolled {
  playerId: string;
  value: number;
  legalTokens: number[];
  kind: LudoMoveKind;
}

export interface LudoMoveMade {
  move: LudoMove;
  nextPlayerId: string | null;
  turnDeadlineAt: number | null;
}

export interface LudoGameResult {
  winnerIds: string[];
  reason: LudoFinishReason;
  standings: Array<Pick<StandingDto, 'placement' | 'outcome' | 'score'> & { playerId: string }>;
}

export type LudoDiceRolledEvent = GameEventEnvelope<LudoDiceRolled>;
export type LudoMoveMadeEvent = GameEventEnvelope<LudoMoveMade>;
export type LudoGameResultEvent = GameEventEnvelope<LudoGameResult>;

/** Shape of `HistoryDetailDto.summary` for ludo sessions. */
export interface LudoSummary {
  finishOrder: string[];
  colours: Record<string, number>;
  tokens: Record<string, number[]>;
  captures: Record<string, number>;
  moveCount: number;
}
