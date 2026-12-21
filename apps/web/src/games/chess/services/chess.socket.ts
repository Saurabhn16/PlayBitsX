import type { GameActionAck } from '@bitlobby/contracts';
import { ChessEvents, type ChessMovePayload } from '@bitlobby/contracts/games/chess';
import { emitCommand } from '../../../infrastructure/socket/socket-client';

const send = (event: string, sessionId: string, payload: unknown, expectedVersion?: number) =>
  emitCommand<GameActionAck>(event, { sessionId, requestId: crypto.randomUUID(), expectedVersion, payload });

/** Chess commands. Every call carries a fresh idempotency key and the version it was based on. */
export const chessSocket = {
  move: (sessionId: string, move: ChessMovePayload, v?: number) => send(ChessEvents.move, sessionId, move, v),
  resign: (sessionId: string, v?: number) => send(ChessEvents.resign, sessionId, {}, v),
  offerDraw: (sessionId: string, v?: number) => send(ChessEvents.offerDraw, sessionId, {}, v),
  respondDraw: (sessionId: string, accept: boolean, v?: number) => send(ChessEvents.respondDraw, sessionId, { accept }, v),
  requestTakeback: (sessionId: string, v?: number) => send(ChessEvents.requestTakeback, sessionId, {}, v),
  respondTakeback: (sessionId: string, accept: boolean, v?: number) => send(ChessEvents.respondTakeback, sessionId, { accept }, v),
};
