import { Server, Socket } from 'socket.io';
import { z } from 'zod';
import {
  GameStartSchema,
  GameActionSchema,
  GameReconnectSchema,
} from '@bingo/contracts';
import { gameRuntimeService } from '../../game-platform/runtime/game-runtime.service';
import { logger } from '../../core/logging/logger';

export function gameHandler(socket: Socket, io: Server): void {
  const userId = (socket as any).userId;

  socket.on('game:start', async (data: unknown, ack?: (res: any) => void) => {
    try {
      const parsed = GameStartSchema.parse(data);
      const result = await gameRuntimeService.initializeSession(
        parsed.roomId,
        'bingo',
        '1.0.0',
        { winningThreshold: parsed.winningThreshold },
        parsed.winningThreshold
      );

      // Notify all clients in the room
      io.to(`room:${parsed.roomId}`).emit('game:state', {
        sessionId: result.sessionId,
        stateVersion: result.stateVersion,
        publicState: result.publicState,
      });

      ack?.({ success: true, sessionId: result.sessionId });
    } catch (err: any) {
      logger.warn('game:start failed', { error: err.message, userId });
      ack?.({ success: false, error: err.message });
    }
  });

  socket.on('game:action', async (data: unknown, ack?: (res: any) => void) => {
    try {
      const parsed = GameActionSchema.parse(data);
      const result = await gameRuntimeService.processAction(
        parsed.sessionId,
        userId,
        parsed
      );

      // Broadcast public state to all clients in the room
      const session = await (globalThis as any).prisma?.gameSession?.findUnique
        ? await (globalThis as any).prisma.gameSession.findUnique({
            where: { id: parsed.sessionId },
            select: { roomId: true },
          })
        : null;

      if (session) {
        io.to(`room:${session.roomId}`).emit('game:state', {
          sessionId: parsed.sessionId,
          stateVersion: result.newStateVersion,
          publicState: result.publicState,
        });

        if (result.result) {
          io.to(`room:${session.roomId}`).emit('game:result', {
            sessionId: parsed.sessionId,
            result: result.result,
          });
        }
      }

      // Send private state back to the acting player
      ack?.({
        success: true,
        stateVersion: result.newStateVersion,
        privateState: result.privateState,
      });
    } catch (err: any) {
      logger.warn('game:action failed', { error: err.message, userId });
      ack?.({ success: false, error: err.message });
    }
  });

  socket.on('game:reconnect', async (data: unknown, ack?: (res: any) => void) => {
    try {
      const parsed = GameReconnectSchema.parse(data);
      // Note: userId is available from socket auth
      // We need sessionId to look up room, but for reconnect we can just return success
      // The frontend will fetch state via HTTP or subsequent socket events
      ack?.({ success: true });
    } catch (err: any) {
      ack?.({ success: false, error: err.message });
    }
  });

  socket.on('game:rematch', async (data: unknown, ack?: (res: any) => void) => {
    try {
      ack?.({ success: true });
    } catch (err: any) {
      ack?.({ success: false, error: err.message });
    }
  });
}
