import type {
  BingoConfig,
  BingoFinishReason,
  BingoPhase,
  BingoPlayerStatus,
} from '@bitlobby/contracts/games/bingo';

export const BINGO_STATE_SCHEMA_VERSION = 1;

export interface BingoPlayer {
  id: string;
  seat: number;
  status: BingoPlayerStatus;
  /** 25 numbers, row-major; a permutation of 1..25. */
  board: number[];
  /** Ids of completed lines (indexes into BINGO_LINES), ascending. */
  completedLines: number[];
  shuffleCount: number;
  /** Turns in a row the server had to call for this player. */
  consecutiveTimeouts: number;
}

export interface BingoCallRecord {
  number: number;
  calledBy: string;
  auto: boolean;
  at: number;
}

/** Authoritative engine state. Immutable: every transition returns a new object. */
export interface BingoState {
  schemaVersion: number;
  phase: BingoPhase;
  hostId: string;
  config: BingoConfig;
  /** Ordered by seat. */
  players: BingoPlayer[];
  /** Index into `players` of the player whose turn it is (PLAYING only). */
  turnIndex: number;
  calls: BingoCallRecord[];
  phaseDeadlineAt: number | null;
  startedPlayingAt: number | null;
  finishedAt: number | null;
  winnerIds: string[];
  finishReason: BingoFinishReason | null;
}

export type BingoAction =
  | { type: 'SHUFFLE_BOARD' }
  | { type: 'START_GAME' }
  | { type: 'CALL_NUMBER'; number: number }
  // system actions (deadlines)
  | { type: 'SETUP_TIMEOUT' }
  | { type: 'TURN_TIMEOUT' };

export type BingoDomainEvent =
  | { type: 'BOARD_SHUFFLED'; playerId: string }
  | { type: 'GAME_STARTED'; firstPlayerId: string; auto: boolean }
  | {
      type: 'NUMBER_CALLED';
      number: number;
      calledBy: string;
      auto: boolean;
      sequence: number;
      nextPlayerId: string | null;
      turnDeadlineAt: number | null;
    }
  | { type: 'LINES_COMPLETED'; playerId: string; newLineIds: number[]; totalLines: number }
  | { type: 'PLAYER_FORFEITED'; playerId: string; reason: 'LEFT' | 'IDLE' }
  | { type: 'GAME_FINISHED'; winnerIds: string[]; reason: BingoFinishReason };

export interface BingoPlayerState {
  board: number[];
}

export const MAX_SHUFFLES = 10;
export const MAX_CONSECUTIVE_TIMEOUTS = 3;
/** Deadline actions arriving this early are still accepted (timer jitter). */
export const DEADLINE_GRACE_MS = 1_000;
