import { z } from 'zod';
import type { GameEventEnvelope, GameStateSync, StandingDto } from '../../platform/dto';

/** Wire contract for Chess. Owned by the chess module; rules come from chess.js on both sides. */
export const CHESS_GAME_ID = 'chess';

export const ChessEvents = {
  // client → server
  move: 'chess:piece:move',
  resign: 'chess:game:resign',
  offerDraw: 'chess:draw:offer',
  respondDraw: 'chess:draw:respond',
  requestTakeback: 'chess:takeback:request',
  respondTakeback: 'chess:takeback:respond',
  // server → client
  moveMade: 'chess:move:made',
  gameState: 'chess:game:state',
  gameResult: 'chess:game:result',
} as const;

/** Minutes + increment seconds. `none` is a casual game with 5 minutes per move. */
export const CHESS_TIME_CONTROLS = {
  '1+0': { initialMs: 60_000, incrementMs: 0 },
  '3+2': { initialMs: 180_000, incrementMs: 2_000 },
  '5+0': { initialMs: 300_000, incrementMs: 0 },
  '10+0': { initialMs: 600_000, incrementMs: 0 },
  '15+10': { initialMs: 900_000, incrementMs: 10_000 },
  none: null,
} as const;
export type ChessTimeControl = keyof typeof CHESS_TIME_CONTROLS;
export const CHESS_TIME_CONTROL_IDS = Object.keys(CHESS_TIME_CONTROLS) as [ChessTimeControl, ...ChessTimeControl[]];

/** Each side must make its first move within this time, or the game is aborted with no result. */
export const CHESS_FIRST_MOVE_MS = 30_000;
/** Per-move limit in casual games (no clock). */
export const CHESS_CASUAL_MOVE_MS = 300_000;
/** A player may offer a draw at most once every this many moves (plies). */
export const CHESS_DRAW_OFFER_INTERVAL = 10;

export const ChessConfigSchema = z.object({
  timeControl: z.enum(CHESS_TIME_CONTROL_IDS).default('10+0'),
  /** The host's colour in the first game; a rematch swaps colours. */
  colour: z.enum(['random', 'white', 'black']).default('random'),
});
export type ChessConfig = z.infer<typeof ChessConfigSchema>;
export const CHESS_DEFAULT_CONFIG: ChessConfig = ChessConfigSchema.parse({});

// ── Action payloads ────────────────────────────────────────────────
const square = z.string().regex(/^[a-h][1-8]$/);
export const ChessMovePayloadSchema = z.object({ from: square, to: square, promotion: z.enum(['q', 'r', 'b', 'n']).optional() });
export type ChessMovePayload = z.infer<typeof ChessMovePayloadSchema>;
export const ChessRespondPayloadSchema = z.object({ accept: z.boolean() });
export const ChessEmptyPayloadSchema = z.object({}).strict();

// ── State ──────────────────────────────────────────────────────────
export type ChessColour = 'w' | 'b';
export type ChessPhase = 'PLAYING' | 'FINISHED';
export type ChessFinishReason =
  | 'CHECKMATE'
  | 'STALEMATE'
  | 'THREEFOLD'
  | 'FIFTY_MOVES'
  | 'INSUFFICIENT_MATERIAL'
  | 'RESIGNATION'
  | 'AGREEMENT'
  | 'TIMEOUT'
  | 'TIMEOUT_DRAW'
  | 'LEFT'
  | 'ABORTED';

export interface ChessMove {
  san: string;
  from: string;
  to: string;
  promotion: string | null;
}

export interface ChessPublicPlayer {
  id: string;
  seat: number;
  colour: ChessColour;
  status: 'ACTIVE' | 'FORFEITED';
  /** Ply count when this player may next offer a draw. */
  nextDrawOfferAt: number;
}

export interface ChessPublicState {
  phase: ChessPhase;
  config: ChessConfig;
  players: ChessPublicPlayer[];
  fen: string;
  moves: ChessMove[];
  turn: ChessColour;
  currentPlayerId: string | null;
  check: boolean;
  /** Remaining time of each side at `turnStartedAt`; null in casual games. */
  clocks: Record<ChessColour, number> | null;
  /** True once both sides have moved: before that, the abort timer runs instead of the clock. */
  clockRunning: boolean;
  turnStartedAt: number;
  /** When the side to move flags, or the game aborts. */
  deadlineAt: number | null;
  drawOfferBy: string | null;
  takebackBy: string | null;
  startedAt: number;
  finishedAt: number | null;
  winnerIds: string[];
  finishReason: ChessFinishReason | null;
}

export interface ChessPrivateState {
  playerId: string;
  colour: ChessColour;
}

export type ChessStateSync = GameStateSync<ChessPublicState, ChessPrivateState>;

// ── Server → client event payloads ──────────────────────────────────
export interface ChessMoveMade {
  ply: number;
  move: ChessMove;
  playerId: string;
}

export interface ChessGameResult {
  winnerIds: string[];
  reason: ChessFinishReason;
  standings: Array<Pick<StandingDto, 'placement' | 'outcome' | 'score'> & { playerId: string }>;
}

export type ChessMoveMadeEvent = GameEventEnvelope<ChessMoveMade>;
export type ChessGameResultEvent = GameEventEnvelope<ChessGameResult>;

/** Shape of `HistoryDetailDto.summary` for chess sessions. */
export interface ChessSummary {
  fen: string;
  moves: string[];
  pgn: string;
  colours: Record<string, ChessColour>;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  timeControl: ChessTimeControl;
}
