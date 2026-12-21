import {
  ErrorCodes,
  PlatformEvents,
  type MatchmakingJoinInput,
  type MatchmakingMatchedPayload,
  type MatchmakingStatusDto,
} from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { logger } from '../../infrastructure/logging/logger';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { Errors } from '../../shared/errors/app-error';
import { KeyedMutex } from '../../shared/utilities/keyed-mutex';
import { requireGame } from '../game-registry/game-registry';
import { gameSessionService } from '../game-sessions/game-session.service';
import { roomsService } from '../rooms/rooms.service';
import { MatchmakingQueue, type QueueEntry } from './matchmaking.queue';

const LOCK = 'matchmaking';

function queuedStatus(entry: QueueEntry, waiting: number): MatchmakingStatusDto {
  return {
    state: 'queued',
    gameId: entry.gameId,
    playerCount: entry.playerCount,
    waiting,
    queuedAt: new Date(entry.queuedAt).toISOString(),
  };
}

/**
 * Game-agnostic matchmaking: players queue for (game, player count); a full
 * bucket becomes a private room and its session starts immediately.
 * In-memory queue: single API instance (see KNOWN_ISSUES.md).
 */
class MatchmakingService {
  private readonly queue = new MatchmakingQueue();
  private readonly mutex = new KeyedMutex();

  status(userId: string): MatchmakingStatusDto {
    const entry = this.queue.entryFor(userId);
    return entry ? queuedStatus(entry, 0) : { state: 'idle' };
  }

  async join(userId: string, socketId: string, input: MatchmakingJoinInput): Promise<MatchmakingStatusDto> {
    const definition = requireGame(input.gameId);
    if (!definition.supportedFeatures.matchmaking) {
      throw Errors.unprocessable(ErrorCodes.FEATURE_NOT_SUPPORTED, `${definition.displayName} has no matchmaking`);
    }
    if (input.playerCount < definition.minPlayers || input.playerCount > definition.maxPlayers) {
      throw Errors.validation(
        `${definition.displayName} supports ${definition.minPlayers}–${definition.maxPlayers} players`,
      );
    }
    const busy = await prisma.gamePlayer.count({ where: { userId, status: 'ACTIVE', session: { status: 'ACTIVE' } } });
    if (busy) throw Errors.conflict(ErrorCodes.PLAYER_IN_ANOTHER_GAME, 'Finish your current game first');

    const { entry, matched, bucket } = await this.mutex.runExclusive(LOCK, async () => {
      if (this.queue.entryFor(userId)) throw Errors.conflict(ErrorCodes.ALREADY_QUEUED, 'You are already in a queue');
      const entry: QueueEntry = { userId, socketId, ...input, queuedAt: Date.now() };
      return { entry, ...this.queue.enqueue(entry) };
    });

    if (!matched) {
      this.broadcastBucket(bucket);
      return queuedStatus(entry, bucket.length);
    }
    void this.createMatch(matched);
    return queuedStatus(entry, matched.length);
  }

  async leave(userId: string): Promise<void> {
    const remaining = await this.mutex.runExclusive(LOCK, async () => this.queue.removeUser(userId));
    if (remaining) this.broadcastBucket(remaining);
    socketGateway.toUser(userId, PlatformEvents.matchmaking.status, { state: 'idle' } satisfies MatchmakingStatusDto);
  }

  async removeSocket(socketId: string): Promise<void> {
    const removed = await this.mutex.runExclusive(LOCK, async () => this.queue.removeSocket(socketId));
    if (!removed) return;
    this.broadcastBucket(removed.remaining);
    socketGateway.toUser(removed.userId, PlatformEvents.matchmaking.status, { state: 'idle' } satisfies MatchmakingStatusDto);
  }

  reset(): void {
    this.queue.clear();
  }

  private broadcastBucket(bucket: QueueEntry[]): void {
    for (const entry of bucket) {
      socketGateway.toUser(entry.userId, PlatformEvents.matchmaking.status, queuedStatus(entry, bucket.length));
    }
  }

  private async createMatch(entries: QueueEntry[]): Promise<void> {
    const userIds = entries.map((e) => e.userId);
    const gameId = entries[0]!.gameId;
    let roomId: string | null = null;
    try {
      const room = await roomsService.createMatchmade(gameId, userIds);
      roomId = room.id;
      const { sessionId } = await gameSessionService.start(room.id, null);
      const payload: MatchmakingMatchedPayload = { gameId, roomId: room.id, sessionId };
      socketGateway.toUsers(userIds, PlatformEvents.matchmaking.matched, payload);
    } catch (err) {
      logger.error({ err, gameId, userIds }, 'failed to create matchmade game');
      if (roomId) for (const userId of userIds) await roomsService.leave(userId, roomId).catch(() => undefined);
      socketGateway.toUsers(userIds, PlatformEvents.matchmaking.status, { state: 'idle' } satisfies MatchmakingStatusDto);
    }
  }
}

export const matchmakingService = new MatchmakingService();
