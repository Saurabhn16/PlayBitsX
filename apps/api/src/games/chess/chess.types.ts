import type { ChessColour, ChessConfig, ChessFinishReason, ChessMove, ChessPhase } from '@bitlobby/contracts/games/chess';

export const CHESS_STATE_SCHEMA_VERSION = 1;

export interface ChessPlayer {
  id: string;
  seat: number;
  colour: ChessColour;
  /** For PGN headers. */
  displayName: string;
  status: 'ACTIVE' | 'FORFEITED';
  /** Ply count when this player may next offer a draw. */
  nextDrawOfferAt: number;
}

export interface ChessMoveRecord extends ChessMove {
  at: number;
}

/** Authoritative engine state. The position is always rebuilt from `moves`. */
export interface ChessState {
  schemaVersion: number;
  phase: ChessPhase;
  config: ChessConfig;
  /** Ordered by seat. */
  players: ChessPlayer[];
  moves: ChessMoveRecord[];
  /** Remaining ms of each side at `turnStartedAt`; null in casual games. */
  clocks: Record<ChessColour, number> | null;
  turnStartedAt: number;
  drawOfferBy: string | null;
  takebackBy: string | null;
  startedAt: number;
  finishedAt: number | null;
  winnerIds: string[];
  finishReason: ChessFinishReason | null;
}

export type ChessAction =
  | { type: 'MOVE'; from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }
  | { type: 'RESIGN' }
  | { type: 'OFFER_DRAW' }
  | { type: 'RESPOND_DRAW'; accept: boolean }
  | { type: 'REQUEST_TAKEBACK' }
  | { type: 'RESPOND_TAKEBACK'; accept: boolean }
  | { type: 'FLAG' }
  | { type: 'ABORT' };

export type ChessDomainEvent =
  | { type: 'MOVE_MADE'; ply: number; move: ChessMove; playerId: string }
  | { type: 'OFFER_CHANGED' }
  | { type: 'PLAYER_FORFEITED'; playerId: string }
  | { type: 'GAME_FINISHED'; winnerIds: string[]; reason: ChessFinishReason };

/** No per-player secrets in this game. */
export type ChessPlayerState = Record<string, never>;

/** Extra time before white's first move, while both pages load. */
export const FIRST_MOVE_GRACE_MS = 5_000;
