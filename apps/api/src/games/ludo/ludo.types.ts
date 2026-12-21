import type {
  LudoCapture,
  LudoConfig,
  LudoFinishReason,
  LudoMoveKind,
  LudoNoMoveReason,
  LudoPhase,
  LudoPlayerStatus,
  LudoTurnPhase,
} from '@bitlobby/contracts/games/ludo';

export const LUDO_STATE_SCHEMA_VERSION = 1;

export interface LudoPlayer {
  id: string;
  seat: number;
  /** 0 red, 1 green, 2 yellow, 3 blue. */
  colour: number;
  status: LudoPlayerStatus;
  /** Progress of each token: -1 base, 0..50 track, 51..55 home column, 56 home. */
  tokens: number[];
  captures: number;
  /** Turns in a row the server had to play for this player. */
  consecutiveTimeouts: number;
  finishedAt: number | null;
}

/** One resolved roll. */
export interface LudoMoveRecord {
  playerId: string;
  roll: number;
  token: number | null;
  from: number | null;
  to: number | null;
  captured: LudoCapture[];
  kind: LudoMoveKind;
  noMove: LudoNoMoveReason | null;
  bonus: boolean;
  finished: boolean;
  at: number;
}

/** Authoritative engine state. Immutable: every transition returns a new object. */
export interface LudoState {
  schemaVersion: number;
  phase: LudoPhase;
  turnPhase: LudoTurnPhase;
  config: LudoConfig;
  /** Ordered by seat. */
  players: LudoPlayer[];
  /** Index into `players` of the player whose turn it is (PLAYING only). */
  turnIndex: number;
  /** Roll waiting for a move (MOVE phase). */
  dice: number | null;
  /** Sixes rolled in a row this turn. */
  sixes: number;
  /** When the server plays the only possible move by itself (MOVE phase). */
  autoMoveAt: number | null;
  moves: LudoMoveRecord[];
  turnDeadlineAt: number | null;
  startedAt: number;
  finishedAt: number | null;
  /** Players with all tokens home, in the order they finished. */
  finishOrder: string[];
  winnerIds: string[];
  finishReason: LudoFinishReason | null;
}

export type LudoAction = { type: 'ROLL' } | { type: 'MOVE'; token: number } | { type: 'TURN_TIMEOUT' } | { type: 'AUTO_MOVE' };

export type LudoDomainEvent =
  | { type: 'DICE_ROLLED'; playerId: string; value: number; legalTokens: number[]; kind: LudoMoveKind }
  | { type: 'MOVE_MADE'; sequence: number; move: LudoMoveRecord; nextPlayerId: string | null; turnDeadlineAt: number | null }
  | { type: 'PLAYER_FORFEITED'; playerId: string; reason: 'LEFT' | 'IDLE' }
  | { type: 'GAME_FINISHED'; winnerIds: string[]; reason: LudoFinishReason };

/** No per-player secrets in this game. */
export type LudoPlayerState = Record<string, never>;

export const MAX_CONSECUTIVE_TIMEOUTS = 3;
/** Extra time on the very first turn, while everyone's page loads. */
export const FIRST_TURN_GRACE_MS = 5_000;
/** Deadline actions arriving this early are still accepted (timer jitter). */
export const DEADLINE_GRACE_MS = 1_000;
/** The only possible move is played after this delay, so players still see it. */
export const ONLY_MOVE_DELAY_MS = 600;
