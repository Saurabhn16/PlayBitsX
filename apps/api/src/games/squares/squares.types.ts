import type { SquaresConfig, SquaresFinishReason, SquaresPhase, SquaresPlayerStatus } from '@bitlobby/contracts/games/squares';

export const SQUARES_STATE_SCHEMA_VERSION = 1;

export interface SquaresPlayer {
  id: string;
  seat: number;
  status: SquaresPlayerStatus;
  /** Turns in a row the server had to move for this player. */
  consecutiveTimeouts: number;
}

export interface SquaresMoveRecord {
  line: number;
  playerId: string;
  /** Boxes this line completed. */
  boxes: number[];
  auto: boolean;
  at: number;
}

/** Authoritative engine state. Immutable: every transition returns a new object. */
export interface SquaresState {
  schemaVersion: number;
  phase: SquaresPhase;
  config: SquaresConfig;
  /** Boxes per side in play (config.gridSize, or chosen by player count). */
  gridSize: number;
  /** Ordered by seat. */
  players: SquaresPlayer[];
  /** Index into `players` of the player whose turn it is (PLAYING only). */
  turnIndex: number;
  /** Every line drawn, in order. Box owners are derived from these. */
  moves: SquaresMoveRecord[];
  /** Boxes the current player has completed this turn. */
  chain: number;
  turnDeadlineAt: number | null;
  startedAt: number;
  finishedAt: number | null;
  winnerIds: string[];
  finishReason: SquaresFinishReason | null;
}

export type SquaresAction = { type: 'DRAW_LINE'; line: number } | { type: 'TURN_TIMEOUT' };

export type SquaresDomainEvent =
  | {
      type: 'LINE_DRAWN';
      sequence: number;
      line: number;
      playerId: string;
      boxes: number[];
      auto: boolean;
      nextPlayerId: string | null;
      turnDeadlineAt: number | null;
    }
  | { type: 'PLAYER_FORFEITED'; playerId: string; reason: 'LEFT' | 'IDLE' }
  | { type: 'GAME_FINISHED'; winnerIds: string[]; reason: SquaresFinishReason };

/** No per-player secrets in this game. */
export type SquaresPlayerState = Record<string, never>;

export const MAX_CONSECUTIVE_TIMEOUTS = 3;
/** Extra time on the very first turn, while everyone's page loads. */
export const FIRST_TURN_GRACE_MS = 5_000;
/** Deadline actions arriving this early are still accepted (timer jitter). */
export const DEADLINE_GRACE_MS = 1_000;
