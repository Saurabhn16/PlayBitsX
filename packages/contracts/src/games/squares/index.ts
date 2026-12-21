import { z } from 'zod';
import type { GameEventEnvelope, GameStateSync, StandingDto } from '../../platform/dto';

/** Wire contract for Connect Square (Dots and Boxes). Owned by the squares module. */
export const SQUARES_GAME_ID = 'squares';

export const SquaresEvents = {
  // client → server
  lineDraw: 'squares:line:draw',
  // server → client
  lineDrawn: 'squares:line:drawn',
  gameState: 'squares:game:state',
  gameResult: 'squares:game:result',
} as const;

// ── Board geometry ──────────────────────────────────────────────────
// A board of n×n boxes has (n+1)×(n+1) dots. Line ids: horizontal lines first,
// row by row (n per row, n+1 rows), then vertical lines (n+1 per row, n rows).
// Boxes are numbered row-major.

export const SQUARES_MIN_GRID = 3;
export const SQUARES_MAX_GRID = 7;

export const lineCount = (n: number) => 2 * n * (n + 1);
export const boxCount = (n: number) => n * n;

export interface LineGeometry {
  orientation: 'H' | 'V';
  /** Dot coordinates (row, col) of both ends. */
  from: readonly [number, number];
  to: readonly [number, number];
}

export function lineGeometry(n: number, line: number): LineGeometry {
  const horizontal = n * (n + 1);
  if (line < horizontal) {
    const r = Math.floor(line / n);
    const c = line % n;
    return { orientation: 'H', from: [r, c], to: [r, c + 1] };
  }
  const v = line - horizontal;
  const r = Math.floor(v / (n + 1));
  const c = v % (n + 1);
  return { orientation: 'V', from: [r, c], to: [r + 1, c] };
}

/** The four line ids around box `box`: top, bottom, left, right. */
export function boxEdges(n: number, box: number): [number, number, number, number] {
  const r = Math.floor(box / n);
  const c = box % n;
  const horizontal = n * (n + 1);
  return [r * n + c, (r + 1) * n + c, horizontal + r * (n + 1) + c, horizontal + r * (n + 1) + c + 1];
}

/** The one or two boxes a line borders. */
export function boxesOfLine(n: number, line: number): number[] {
  const { orientation, from } = lineGeometry(n, line);
  const [r, c] = from;
  const boxes: number[] = [];
  if (orientation === 'H') {
    if (r > 0) boxes.push((r - 1) * n + c);
    if (r < n) boxes.push(r * n + c);
  } else {
    if (c > 0) boxes.push(r * n + c - 1);
    if (c < n) boxes.push(r * n + c);
  }
  return boxes;
}

/** Grid used when the room leaves it on "Auto": 4×4 for 2 players, 5×5 for more. */
export const autoGridSize = (players: number) => (players <= 2 ? 4 : 5);

// ── Configuration ───────────────────────────────────────────────────
export const SquaresConfigSchema = z.object({
  /** Boxes per side; null = pick by player count (autoGridSize). */
  gridSize: z.number().int().min(SQUARES_MIN_GRID).max(SQUARES_MAX_GRID).nullable().default(null),
  turnTimeLimitSeconds: z.number().int().min(10).max(120).default(30),
});
export type SquaresConfig = z.infer<typeof SquaresConfigSchema>;
export const SQUARES_DEFAULT_CONFIG: SquaresConfig = SquaresConfigSchema.parse({});

// ── Client → server payloads (inside GameActionEnvelope.payload) ────
export const SquaresLineDrawPayloadSchema = z.object({
  line: z.number().int().min(0).max(lineCount(SQUARES_MAX_GRID) - 1),
});
export type SquaresLineDrawPayload = z.infer<typeof SquaresLineDrawPayloadSchema>;

// ── State ───────────────────────────────────────────────────────────
export type SquaresPhase = 'PLAYING' | 'FINISHED';
export type SquaresPlayerStatus = 'ACTIVE' | 'FORFEITED';
export type SquaresFinishReason = 'BOARD_COMPLETE' | 'LAST_PLAYER_STANDING';

export interface SquaresPublicPlayer {
  id: string;
  seat: number;
  status: SquaresPlayerStatus;
  boxes: number;
}

export interface SquaresMove {
  /** 1-based move order. */
  sequence: number;
  line: number;
  playerId: string;
  /** Boxes this line completed (it earns another turn when not empty). */
  boxes: number[];
  /** Drawn by the server because the player's turn timed out. */
  auto: boolean;
}

export interface SquaresPublicState {
  phase: SquaresPhase;
  config: SquaresConfig;
  /** Boxes per side actually in play. */
  gridSize: number;
  players: SquaresPublicPlayer[];
  /** Per line id: who drew it, or null. */
  lines: (string | null)[];
  /** Per box id: who completed it, or null. */
  boxes: (string | null)[];
  lastMove: SquaresMove | null;
  moveCount: number;
  currentPlayerId: string | null;
  /** Boxes the current player has completed this turn (they keep going). */
  chain: number;
  turnDeadlineAt: number | null;
  startedAt: number;
  finishedAt: number | null;
  winnerIds: string[];
  finishReason: SquaresFinishReason | null;
}

export interface SquaresPrivateState {
  playerId: string;
  status: SquaresPlayerStatus;
}

export type SquaresStateSync = GameStateSync<SquaresPublicState, SquaresPrivateState>;

// ── Server → client event payloads ──────────────────────────────────
export interface SquaresLineDrawn {
  move: SquaresMove;
  nextPlayerId: string | null;
  turnDeadlineAt: number | null;
}

export interface SquaresGameResult {
  winnerIds: string[];
  reason: SquaresFinishReason;
  standings: Array<Pick<StandingDto, 'placement' | 'outcome' | 'score'> & { playerId: string }>;
}

export type SquaresLineDrawnEvent = GameEventEnvelope<SquaresLineDrawn>;
export type SquaresGameResultEvent = GameEventEnvelope<SquaresGameResult>;

/** Shape of `HistoryDetailDto.summary` for squares sessions. */
export interface SquaresSummary {
  gridSize: number;
  lines: (string | null)[];
  boxes: (string | null)[];
  moveCount: number;
  /** Seat of each player id, so replays keep the colours of the live game. */
  seats: Record<string, number>;
}
