import { prisma } from '../../infrastructure/database/prisma';
import { AppError } from '../../core/errors/error-handler';

export interface GameSessionData {
  id: string;
  roomId: string;
  gameType: string;
  gameVersion: string;
  status: string;
  stateVersion: number;
  currentTurnId?: string;
  winnerId?: string;
  winningThreshold: number;
  publicState: Record<string, unknown>;
  privateStates: Record<string, unknown>;
  result?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
}

export class GameSessionRepository {
  async create(data: {
    roomId: string;
    gameType: string;
    gameVersion: string;
    status: string;
    stateVersion: number;
    currentTurnId?: string;
    winningThreshold: number;
    publicState: Record<string, unknown>;
    privateStates: Record<string, unknown>;
  }) {
    return prisma.gameSession.create({
      data: {
        roomId: data.roomId,
        gameType: data.gameType,
        gameVersion: data.gameVersion,
        status: data.status,
        stateVersion: data.stateVersion,
        currentTurnId: data.currentTurnId,
        winningThreshold: data.winningThreshold,
        publicState: data.publicState,
        privateStates: data.privateStates,
      },
    });
  }

  async findById(id: string) {
    return prisma.gameSession.findUnique({
      where: { id },
      include: {
        room: {
          include: {
            roomPlayers: { include: { user: true } },
          },
        },
      },
    });
  }

  async updateState(
    id: string,
    data: {
      stateVersion: number;
      status?: string;
      currentTurnId?: string;
      winnerId?: string;
      publicState?: Record<string, unknown>;
      privateStates?: Record<string, unknown>;
      result?: Record<string, unknown>;
      completedAt?: Date;
    }
  ) {
    return prisma.gameSession.update({
      where: { id },
      data: {
        stateVersion: data.stateVersion,
        ...(data.status && { status: data.status }),
        ...(data.currentTurnId && { currentTurnId: data.currentTurnId }),
        ...(data.winnerId && { winnerId: data.winnerId }),
        ...(data.publicState && { publicState: data.publicState }),
        ...(data.privateStates && { privateStates: data.privateStates }),
        ...(data.result && { result: data.result }),
        ...(data.completedAt && { completedAt: data.completedAt }),
        updatedAt: new Date(),
      },
    });
  }

  async createSnapshot(data: {
    sessionId: string;
    version: number;
    state: Record<string, unknown>;
  }) {
    return prisma.gameSnapshot.create({
      data: {
        sessionId: data.sessionId,
        version: data.version,
        state: data.state,
      },
    });
  }

  async getLatestSnapshot(sessionId: string) {
    return prisma.gameSnapshot.findFirst({
      where: { sessionId },
      orderBy: { version: 'desc' },
    });
  }

  async createGameAction(data: {
    sessionId: string;
    userId: string;
    actionType: string;
    payload: Record<string, unknown>;
    idempotencyKey: string;
    stateVersion: number;
  }) {
    return prisma.gameAction.create({
      data: {
        sessionId: data.sessionId,
        userId: data.userId,
        actionType: data.actionType,
        payload: data.payload,
        idempotencyKey: data.idempotencyKey,
        stateVersion: data.stateVersion,
      },
    });
  }

  async findActionByIdempotencyKey(idempotencyKey: string) {
    return prisma.gameAction.findUnique({
      where: { idempotencyKey },
    });
  }

  async updateRoomStatus(roomId: string, status: string) {
    return prisma.gameRoom.update({
      where: { id: roomId },
      data: { status },
    });
  }
}

export const gameSessionRepository = new GameSessionRepository();
