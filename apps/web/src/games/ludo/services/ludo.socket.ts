import type { GameActionAck } from '@bitlobby/contracts';
import { LudoEvents } from '@bitlobby/contracts/games/ludo';
import { emitCommand } from '../../../infrastructure/socket/socket-client';

/** Ludo commands. Every call carries a fresh idempotency key and the version it was based on. */
export const ludoSocket = {
  roll: (sessionId: string, expectedVersion?: number) =>
    emitCommand<GameActionAck>(LudoEvents.roll, { sessionId, requestId: crypto.randomUUID(), expectedVersion, payload: {} }),
  move: (sessionId: string, token: number, expectedVersion?: number) =>
    emitCommand<GameActionAck>(LudoEvents.move, { sessionId, requestId: crypto.randomUUID(), expectedVersion, payload: { token } }),
};
