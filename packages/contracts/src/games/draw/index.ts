import { z } from 'zod';
import type { GameEventEnvelope, GameStateSync, StandingDto } from '../../platform/dto';

/** Wire contract for Draw & Guess. Owned by the draw module. */
export const DRAW_GAME_ID = 'draw';

export const DrawEvents = {
  // client → server (actions)
  chooseWord: 'draw:word:choose',
  guess: 'draw:guess:send',
  // client → other clients (relay: the drawer's canvas, not saved per message)
  stroke: 'draw:canvas:stroke',
  fill: 'draw:canvas:fill',
  undo: 'draw:canvas:undo',
  clear: 'draw:canvas:clear',
  // server → client
  feed: 'draw:feed:message',
  turnEnded: 'draw:turn:ended',
  gameState: 'draw:game:state',
  gameResult: 'draw:game:result',
} as const;

// ── Canvas ─────────────────────────────────────────────────────────
export const DRAW_CANVAS = { width: 800, height: 600 } as const;
export const DRAW_COLOURS = [
  '#111827', '#ffffff', '#9ca3af', '#ef4444', '#f97316', '#eab308',
  '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#92400e',
] as const;
/** Brush widths in canvas units: small, medium, large. */
export const DRAW_SIZES = [4, 10, 24] as const;

const coord = z.number().int().min(0).max(DRAW_CANVAS.width);
/** One piece of a stroke: points (x, y pairs) added to stroke `id`. */
export const DrawStrokeSchema = z.object({
  id: z.number().int().min(0).max(1_000_000),
  c: z.number().int().min(0).max(DRAW_COLOURS.length - 1),
  w: z.number().int().min(0).max(DRAW_SIZES.length - 1),
  p: z.array(coord).min(2).max(160).refine((p) => p.length % 2 === 0, 'points come in pairs'),
});
export type DrawStroke = z.infer<typeof DrawStrokeSchema>;
export const DrawFillSchema = z.object({ x: coord, y: coord, c: z.number().int().min(0).max(DRAW_COLOURS.length - 1) });
export type DrawFill = z.infer<typeof DrawFillSchema>;
export const DrawEmptySchema = z.object({}).strict();

/** A saved drawing: strokes and fills in drawing order. */
export type DrawingItem = { c: number; w: number; p: number[] } | { fill: true; x: number; y: number; c: number };
export interface Drawing {
  items: DrawingItem[];
}

// ── Config and actions ─────────────────────────────────────────────
export const DRAW_CHOOSE_SECONDS = 15;
export const DRAW_REVEAL_SECONDS = 5;

export const DrawConfigSchema = z.object({
  rounds: z.number().int().min(2).max(5).default(3),
  drawSeconds: z.union([z.literal(60), z.literal(80), z.literal(100), z.literal(120)]).default(80),
  /** Reveal letters at 50% and 75% of the drawing time. */
  hints: z.boolean().default(true),
});
export type DrawConfig = z.infer<typeof DrawConfigSchema>;
export const DRAW_DEFAULT_CONFIG: DrawConfig = DrawConfigSchema.parse({});

export const DrawChooseWordPayloadSchema = z.object({ index: z.number().int().min(0).max(2) });
export const DrawGuessPayloadSchema = z.object({ text: z.string().trim().min(1).max(100) });

// ── State ──────────────────────────────────────────────────────────
export type DrawPhase = 'CHOOSING' | 'DRAWING' | 'REVEAL' | 'FINISHED';
export type DrawFinishReason = 'ROUNDS_COMPLETE' | 'NOT_ENOUGH_PLAYERS';
export type DrawTurnEndReason = 'ALL_GUESSED' | 'TIME_UP' | 'DRAWER_LEFT';
export type DrawDifficulty = 'easy' | 'medium' | 'hard';

export interface DrawPublicPlayer {
  id: string;
  seat: number;
  status: 'ACTIVE' | 'FORFEITED';
  score: number;
  /** Guessed the word this turn. */
  guessed: boolean;
  /** Points won this turn. */
  turnPoints: number;
}

export interface DrawGalleryItem {
  turn: number;
  round: number;
  drawerId: string;
  word: string;
  drawing: Drawing | null;
}

export interface DrawPublicState {
  phase: DrawPhase;
  config: DrawConfig;
  round: number;
  /** 1-based turn number across the game. */
  turn: number;
  turnsTotal: number;
  drawerId: string | null;
  /** The word with unknown letters as "_" (spaces kept), while drawing. */
  mask: string | null;
  /** The word, once the turn is over (REVEAL). */
  word: string | null;
  phaseEndsAt: number | null;
  /** Drawing started (for the hint timeline). */
  drawStartedAt: number | null;
  players: DrawPublicPlayer[];
  /** Players who guessed this turn, in order. */
  guessedIds: string[];
  lastTurnReason: DrawTurnEndReason | null;
  startedAt: number;
  finishedAt: number | null;
  winnerIds: string[];
  finishReason: DrawFinishReason | null;
  /** Every drawing with its word, once the game is over. */
  gallery: DrawGalleryItem[];
}

export interface DrawPrivateState {
  playerId: string;
  /** The word: the drawer's, or everyone's once guessed. */
  word: string | null;
  /** Words to pick from (drawer, while choosing). */
  choices: Array<{ word: string; difficulty: DrawDifficulty }>;
}

export type DrawStateSync = GameStateSync<DrawPublicState, DrawPrivateState>;

// ── Server → client event payloads ──────────────────────────────────
export interface DrawFeedMessage {
  kind: 'guess' | 'correct' | 'close' | 'chat';
  playerId: string;
  /** Absent for correct guesses: the word is never shown. */
  text?: string;
  points?: number;
  /** Chat seen only by the drawer and players who guessed. */
  guessedOnly?: boolean;
}

export interface DrawTurnEnded {
  turn: number;
  word: string;
  drawerId: string;
  points: Record<string, number>;
  reason: DrawTurnEndReason;
}

export interface DrawGameResult {
  winnerIds: string[];
  reason: DrawFinishReason;
  standings: Array<Pick<StandingDto, 'placement' | 'outcome' | 'score'> & { playerId: string }>;
}

export type DrawFeedEvent = GameEventEnvelope<DrawFeedMessage>;
export type DrawTurnEndedEvent = GameEventEnvelope<DrawTurnEnded>;
export type DrawGameResultEvent = GameEventEnvelope<DrawGameResult>;

/** Shape of `HistoryDetailDto.summary` for draw sessions. */
export interface DrawSummary {
  gallery: DrawGalleryItem[];
  scores: Record<string, number>;
}

/** Lower case, no accents, single spaces: how guesses are compared. */
export function normaliseGuess(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-_]/g, ' ').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
}
