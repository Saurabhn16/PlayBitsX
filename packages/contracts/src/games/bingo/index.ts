import { z } from 'zod';
import type { GameEventEnvelope, GameStateSync, StandingDto } from '../../platform/dto';

/** Wire contract for the Bingo game module. Owned by the Bingo module. */
export const BINGO_GAME_ID = 'bingo';

export const BingoEvents = {
  // client → server
  boardShuffle: 'bingo:board:shuffle',
  gameStart: 'bingo:game:start',
  numberCall: 'bingo:number:call',
  // server → client
  numberCalled: 'bingo:number:called',
  lineCompleted: 'bingo:line:completed',
  gameState: 'bingo:game:state',
  gameResult: 'bingo:game:result',
} as const;

// ── Board geometry ──────────────────────────────────────────────────
export const BINGO_BOARD_SIZE = 5;
export const BINGO_CELL_COUNT = BINGO_BOARD_SIZE * BINGO_BOARD_SIZE;
/** Numbers on a board are 1..BINGO_MAX_NUMBER, each exactly once. */
export const BINGO_MAX_NUMBER = BINGO_CELL_COUNT;
export const BINGO_LETTERS = ['B', 'I', 'N', 'G', 'O'] as const;

/**
 * The 12 lines (5 rows, 5 columns, 2 diagonals) as row-major cell positions.
 * Line ids on the wire are indexes into this array.
 */
export const BINGO_LINES: readonly (readonly number[])[] = (() => {
  const n = BINGO_BOARD_SIZE;
  const range = [...Array(n).keys()];
  const rows = range.map((r) => range.map((c) => r * n + c));
  const cols = range.map((c) => range.map((r) => r * n + c));
  const diagonal = range.map((i) => i * n + i);
  const antiDiagonal = range.map((i) => i * n + (n - 1 - i));
  return [...rows, ...cols, diagonal, antiDiagonal];
})();

// ── Configuration ───────────────────────────────────────────────────
export const BingoConfigSchema = z.object({
  /** Lines needed to win. Classic B-I-N-G-O is 5. */
  winningLines: z.number().int().min(1).max(BINGO_LINES.length).default(5),
  turnTimeLimitSeconds: z.number().int().min(10).max(120).default(30),
  setupTimeLimitSeconds: z.number().int().min(15).max(180).default(60),
});
export type BingoConfig = z.infer<typeof BingoConfigSchema>;
export const BINGO_DEFAULT_CONFIG: BingoConfig = BingoConfigSchema.parse({});

// ── Client → server payloads (inside GameActionEnvelope.payload) ────
export const BingoEmptyPayloadSchema = z.object({}).strict();
export const BingoNumberCallPayloadSchema = z.object({
  number: z.number().int().min(1).max(BINGO_MAX_NUMBER),
});
export type BingoNumberCallPayload = z.infer<typeof BingoNumberCallPayloadSchema>;

// ── State ───────────────────────────────────────────────────────────
export type BingoPhase = 'SETUP' | 'PLAYING' | 'FINISHED';
export type BingoPlayerStatus = 'ACTIVE' | 'FORFEITED';
export type BingoFinishReason = 'LINES_COMPLETED' | 'LAST_PLAYER_STANDING';

export interface BingoLineCounts {
  rows: number;
  columns: number;
  diagonals: number;
}

/** Completed lines by kind; ids index BINGO_LINES (rows, then columns, then diagonals). */
export function countLinesByKind(lineIds: readonly number[]): BingoLineCounts {
  const counts: BingoLineCounts = { rows: 0, columns: 0, diagonals: 0 };
  for (const id of lineIds) {
    if (id < BINGO_BOARD_SIZE) counts.rows++;
    else if (id < 2 * BINGO_BOARD_SIZE) counts.columns++;
    else counts.diagonals++;
  }
  return counts;
}

export interface BingoPublicPlayer {
  id: string;
  seat: number;
  status: BingoPlayerStatus;
  completedLines: number;
  /** Which kinds of lines; counts only, so boards stay secret until the end. */
  lines: BingoLineCounts;
}

export interface BingoCall {
  sequence: number;
  number: number;
  calledBy: string;
  /** Called by the server because the player's turn timed out. */
  auto: boolean;
}

export interface BingoPublicState {
  phase: BingoPhase;
  hostId: string;
  config: BingoConfig;
  players: BingoPublicPlayer[];
  currentPlayerId: string | null;
  /** Who calls first, announced during setup (rotates with rematches). */
  startingPlayerId: string | null;
  calls: BingoCall[];
  /** Setup or turn deadline, epoch ms. */
  phaseDeadlineAt: number | null;
  winnerIds: string[];
  finishReason: BingoFinishReason | null;
  /** Epoch ms when calling began and when the game ended (match duration). */
  startedPlayingAt: number | null;
  finishedAt: number | null;
  /** All boards, revealed once the game is finished. */
  revealedBoards: Record<string, number[]> | null;
}

export interface BingoPrivateState {
  playerId: string;
  status: BingoPlayerStatus;
  /** 25 numbers, row-major. */
  board: number[];
  completedLineIds: number[];
  shufflesRemaining: number;
}

export type BingoStateSync = GameStateSync<BingoPublicState, BingoPrivateState>;

// ── Server → client event payloads ──────────────────────────────────
export interface BingoNumberCalled {
  call: BingoCall;
  nextPlayerId: string | null;
  turnDeadlineAt: number | null;
}

export interface BingoLineCompleted {
  playerId: string;
  newLines: number;
  totalLines: number;
}

export interface BingoGameResult {
  winnerIds: string[];
  reason: BingoFinishReason;
  standings: Array<Pick<StandingDto, 'placement' | 'outcome' | 'score'> & { playerId: string }>;
  boards: Record<string, number[]>;
}

export type BingoNumberCalledEvent = GameEventEnvelope<BingoNumberCalled>;
export type BingoLineCompletedEvent = GameEventEnvelope<BingoLineCompleted>;
export type BingoGameResultEvent = GameEventEnvelope<BingoGameResult>;
