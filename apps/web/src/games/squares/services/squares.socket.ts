import type { GameActionAck } from '@bitlobby/contracts';
import { SquaresEvents } from '@bitlobby/contracts/games/squares';
import { emitCommand } from '../../../infrastructure/socket/socket-client';

/** Connect Square commands. Every call carries a fresh idempotency key and the version it was based on. */
export const squaresSocket = {
  drawLine: (sessionId: string, line: number, expectedVersion?: number) =>
    emitCommand<GameActionAck>(SquaresEvents.lineDraw, { sessionId, requestId: crypto.randomUUID(), expectedVersion, payload: { line } }),
};
