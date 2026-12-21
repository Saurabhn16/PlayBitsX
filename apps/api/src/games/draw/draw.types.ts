import type {
  DrawConfig,
  DrawDifficulty,
  DrawFeedMessage,
  DrawFinishReason,
  Drawing,
  DrawPhase,
  DrawTurnEndReason,
} from '@bitlobby/contracts/games/draw';

export const DRAW_STATE_SCHEMA_VERSION = 1;

export interface DrawPlayer {
  id: string;
  seat: number;
  status: 'ACTIVE' | 'FORFEITED';
  score: number;
}

export interface DrawGuess {
  playerId: string;
  points: number;
  at: number;
}

export interface DrawTurnRecord {
  turn: number;
  round: number;
  drawerId: string;
  word: string;
  points: Record<string, number>;
  drawing: Drawing | null;
  reason: DrawTurnEndReason;
  endedAt: number;
}

/** Authoritative engine state. Strokes are not part of it: they go over the relay. */
export interface DrawState {
  schemaVersion: number;
  phase: DrawPhase;
  config: DrawConfig;
  /** Ordered by seat. */
  players: DrawPlayer[];
  /** Who draws, in order, each round. */
  order: string[];
  /** 0-based index into the rounds × order sequence. */
  turn: number;
  choices: Array<{ word: string; difficulty: DrawDifficulty }>;
  word: string | null;
  /** Letter positions revealed as hints. */
  revealed: number[];
  phaseEndsAt: number | null;
  drawStartedAt: number | null;
  /** Correct guesses this turn, in order. */
  guesses: DrawGuess[];
  turnPoints: Record<string, number>;
  /** Finished turns, with their drawings once saved. */
  turns: DrawTurnRecord[];
  usedWords: string[];
  lastTurnReason: DrawTurnEndReason | null;
  startedAt: number;
  finishedAt: number | null;
  winnerIds: string[];
  finishReason: DrawFinishReason | null;
}

export type DrawAction =
  | { type: 'CHOOSE_WORD'; index: number }
  | { type: 'GUESS'; text: string }
  | { type: 'ADVANCE' }
  | { type: 'SAVE_DRAWING'; turn: number; drawing: Drawing };

/** `to`: everyone, or only these players. */
export type DrawDomainEvent =
  | { type: 'FEED'; message: DrawFeedMessage; to: 'all' | string[] }
  | { type: 'TURN_ENDED'; record: DrawTurnRecord }
  | { type: 'PLAYER_FORFEITED'; playerId: string }
  | { type: 'GAME_FINISHED'; winnerIds: string[]; reason: DrawFinishReason };

/** No per-player state beyond what DrawState holds. */
export type DrawPlayerState = Record<string, never>;

/** Extra time on the very first choice, while everyone's page loads. */
export const FIRST_TURN_GRACE_MS = 5_000;
/** Most points kept in one saved drawing; longer drawings are thinned out. */
export const MAX_DRAWING_POINTS = 3_000;
