import type { GameActionAck } from '@bitlobby/contracts';
import { BingoEvents } from '@bitlobby/contracts/games/bingo';
import { emitCommand } from '../../../infrastructure/socket/socket-client';

function requestId(): string {
  return crypto.randomUUID();
}

function send(event: string, sessionId: string, expectedVersion: number | undefined, payload: unknown = {}) {
  return emitCommand<GameActionAck>(event, { sessionId, requestId: requestId(), expectedVersion, payload });
}

/** Bingo commands. Every call carries a fresh idempotency key and the version it was based on. */
export const bingoSocket = {
  shuffle: (sessionId: string, version?: number) => send(BingoEvents.boardShuffle, sessionId, version),
  start: (sessionId: string, version?: number) => send(BingoEvents.gameStart, sessionId, version),
  callNumber: (sessionId: string, number: number, version?: number) =>
    send(BingoEvents.numberCall, sessionId, version, { number }),
};
