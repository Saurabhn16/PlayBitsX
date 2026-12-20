import { prisma } from '../../infrastructure/database/prisma';
import { gameRegistry } from '@bingo/game-sdk';
import { bingoEngine } from '@bingo/bingo-engine';
import {
  GameEngine,
  GamePlayer,
  GameAction,
  GameState,
} from '@bingo/game-sdk';
import { AppError } from '../../core/errors/error-handler';
import { logger } from '../../core/logging/logger';
import { idempotencyService } from '../actions/idempotency.service';
import { stateVersionService } from '../state/state-version.service';
import { gameSessionRepository } from '../persistence/game-session.repository';

export interface ProcessActionResult {
  success: boolean;
  newStateVersion: number;
  publicState: Record<string, unknown>;
  privateState: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error?: string;
}

export class GameRuntimeService {
  private readonly MAX_RETRIES = 3;

  async processAction(
    sessionId: string,
    userId: string,
    action: GameAction
  ): Promise<ProcessActionResult> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= this.MAX_RETRIES; attempt++) {
      try {
        return await this.processActionWithTransaction(sessionId, userId, action);
      } catch (err: any) {
        lastError = err;
        if (
          err.code === 'P4001' ||
          err.message?.includes('serialization') ||
          err.message?.includes('Unable to run')
        ) {
          logger.warn('Serialization conflict, retrying', {
            sessionId,
            userId,
            attempt,
            error: err.message,
          });
          await new Promise((resolve) => setTimeout(resolve, 100 * attempt));
          continue;
        }
        throw err;
      }
    }

    throw lastError || new Error('Max retries exceeded');
  }

  private async processActionWithTransaction(
    sessionId: string,
    userId: string,
    action: GameAction
  ): Promise<ProcessActionResult> {
    return prisma.$transaction(async (tx) => {
      // 1. Check idempotency
      const existing = await tx.gameAction.findUnique({
        where: { idempotencyKey: action.idempotencyKey },
      });
      if (existing) {
        logger.warn('Duplicate action detected', {
          sessionId,
          userId,
          idempotencyKey: action.idempotencyKey,
        });
        throw new AppError('Duplicate action', 409);
      }

      // 2. Lock the session row for update
      const session = await tx.gameSession.findUnique({
        where: { id: sessionId },
      });
      if (!session) {
        throw new AppError('Game session not found', 404);
      }

      // 3. Validate state version
      if (session.stateVersion !== action.expectedStateVersion) {
        throw new AppError(
          `State version mismatch. Expected ${action.expectedStateVersion}, got ${session.stateVersion}`,
          409
        );
      }

      // 4. Get engine
      const engine = gameRegistry.get(session.gameType, session.gameVersion);

      // 5. Get players
      const roomPlayers = await tx.roomPlayer.findMany({
        where: { roomId: session.roomId },
        include: { user: true },
      });

      const players: GamePlayer[] = roomPlayers.map((rp) => ({
        id: rp.userId,
        username: rp.user.username,
        position: rp.position,
        isReady: rp.isReady,
        joinedAt: rp.joinedAt,
      }));

      // 6. Recover state from snapshot or current public state
      const latestSnapshot = await tx.gameSnapshot.findFirst({
        where: { sessionId },
        orderBy: { version: 'desc' },
      });

      let state: GameState;
      if (latestSnapshot) {
        state = engine.recoverState({
          version: latestSnapshot.version,
          state: latestSnapshot.state as Record<string, unknown>,
        });
      } else {
        state = {
          version: session.stateVersion,
          status: session.status as any,
          currentTurnId: session.currentTurnId,
          winnerId: session.winnerId,
        } as GameState;
      }

      // 7. Validate action
      engine.validateAction(state, action, userId);

      // 8. Apply action
      const newState = engine.applyAction(state, action, userId);

      // 9. Calculate result if game completed
      const result = engine.calculateResult(newState);

      // 10. Serialize states
      const publicState = engine.serializePublicState(newState);
      const privateState = engine.serializePrivateState(newState, userId);

      // 11. Persist action
      await tx.gameAction.create({
        data: {
          sessionId,
          userId,
          actionType: action.type,
          payload: action.payload,
          idempotencyKey: action.idempotencyKey,
          stateVersion: newState.version,
        },
      });

      // 12. Persist snapshot
      await tx.gameSnapshot.create({
        data: {
          sessionId,
          version: newState.version,
          state: newState as Record<string, unknown>,
        },
      });

      // 13. Update session
      const updateData: any = {
        stateVersion: newState.version,
        publicState,
        updatedAt: new Date(),
      };

      if (newState.status === 'COMPLETED' && newState.winnerId) {
        updateData.status = 'COMPLETED';
        updateData.winnerId = newState.winnerId;
        updateData.completedAt = new Date();
        updateData.result = result;
      } else if (newState.currentTurnId) {
        updateData.currentTurnId = newState.currentTurnId;
        if (newState.status === 'PLAYING') {
          updateData.status = 'PLAYING';
        }
      }

      await tx.gameSession.update({
        where: { id: sessionId },
        data: updateData,
      });

      // 14. Update room status if needed
      if (newState.status === 'PLAYING') {
        await tx.gameRoom.update({
          where: { id: session.roomId },
          data: { status: 'PLAYING' },
        });
      }

      return {
        success: true,
        newStateVersion: newState.version,
        publicState,
        privateState,
        result: result || null,
      };
    });
  }

  async initializeSession(
    roomId: string,
    gameType: string,
    gameVersion: string,
    config: Record<string, unknown>,
    winningThreshold: number
  ) {
    const engine = gameRegistry.get(gameType, gameVersion);

    const room = await prisma.gameRoom.findUnique({
      where: { id: roomId },
      include: { roomPlayers: { include: { user: true } } },
    });
    if (!room) throw new AppError('Room not found', 404);

    const players: GamePlayer[] = room.roomPlayers.map((rp) => ({
      id: rp.userId,
      username: rp.user.username,
      position: rp.position,
      isReady: rp.isReady,
      joinedAt: rp.joinedAt,
    }));

    if (players.length < engine.manifest.minPlayers) {
      throw new AppError('Not enough players to start', 400);
    }

    const validatedConfig = engine.validateConfig(config);
    const initialState = engine.createInitialState(validatedConfig, players);

    return prisma.$transaction(async (tx) => {
      const session = await tx.gameSession.create({
        data: {
          roomId,
          gameType,
          gameVersion,
          status: 'WAITING',
          stateVersion: initialState.version,
          currentTurnId: initialState.currentTurnId,
          winningThreshold,
          publicState: engine.serializePublicState(initialState),
          privateStates: {},
        },
      });

      await tx.gameSnapshot.create({
        data: {
          sessionId: session.id,
          version: initialState.version,
          state: initialState as Record<string, unknown>,
        },
      });

      await tx.gameRoom.update({
        where: { id: roomId },
        data: { status: 'STARTING' },
      });

      return {
        sessionId: session.id,
        stateVersion: session.stateVersion,
        publicState: session.publicState,
      };
    });
  }

  async getSessionState(sessionId: string, userId: string) {
    const session = await prisma.gameSession.findUnique({
      where: { id: sessionId },
      include: {
        room: {
          include: {
            roomPlayers: { include: { user: true } },
          },
        },
      },
    });
    if (!session) throw new AppError('Session not found', 404);

    // Verify user is in room
    const isMember = session.room.roomPlayers.some((rp) => rp.userId === userId);
    if (!isMember) throw new AppError('Not authorized', 403);

    const engine = gameRegistry.get(session.gameType, session.gameVersion);
    const latestSnapshot = await prisma.gameSnapshot.findFirst({
      where: { sessionId },
      orderBy: { version: 'desc' },
    });

    let state: GameState;
    if (latestSnapshot) {
      state = engine.recoverState({
        version: latestSnapshot.version,
        state: latestSnapshot.state as Record<string, unknown>,
      });
    } else {
      state = {
        version: session.stateVersion,
        status: session.status as any,
        currentTurnId: session.currentTurnId,
        winnerId: session.winnerId,
      } as GameState;
    }

    return {
      sessionId: session.id,
      stateVersion: session.stateVersion,
      status: session.status,
      publicState: engine.serializePublicState(state),
      privateState: engine.serializePrivateState(state, userId),
      currentTurnId: session.currentTurnId,
      winnerId: session.winnerId,
    };
  }
}

export const gameRuntimeService = new GameRuntimeService();
