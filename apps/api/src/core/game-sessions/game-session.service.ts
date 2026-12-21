import {
  ErrorCodes,
  PlatformEvents,
  type SessionDto,
  type SessionEndedPayload,
  type SessionPlayerLeftPayload,
  type SessionStartedPayload,
} from '@bitlobby/contracts';
import type { AnyGameDefinition } from '@bitlobby/game-sdk';
import type { GameActionAck, GameStateSync, RelaySyncDto } from '@bitlobby/contracts';
import type { GamePlayer, GameSession, User } from '@prisma/client';
import { Prisma, prisma, withTransaction } from '../../infrastructure/database/prisma';
import { logger } from '../../infrastructure/logging/logger';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { KeyedTimerScheduler } from '../../infrastructure/workers/timer-scheduler';
import { AppError, Errors } from '../../shared/errors/app-error';
import { platformEvents } from '../events/platform-events';
import { gameRegistry, parseGameConfig } from '../game-registry/game-registry';
import { presenceService } from '../presence/presence.service';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';
import { createGameContext } from './game-context';
import { RelayHub } from './game-relay';
import { GameRuntime, type RuntimeCommand, type RuntimeOutcome } from './game-runtime';
import { buildStateSync, publishGameEvents, publishStateSync } from './game-session.publisher';

type SessionWithPlayers = GameSession & {
  players: (GamePlayer & { user: Pick<User, 'id' | 'username' | 'displayName' | 'avatarColor'> })[];
};

function toSessionDto(session: SessionWithPlayers): SessionDto {
  return {
    id: session.id,
    roomId: session.roomId,
    gameId: session.gameId,
    gameVersion: session.gameVersion,
    status: session.status,
    version: session.stateVersion,
    config: session.config as Record<string, unknown>,
    players: [...session.players]
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        user: toUserSummary(p.user),
        seat: p.seat,
        status: p.status,
        connected: presenceService.statusOf(p.userId) !== 'offline',
      })),
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
  };
}

const sessionInclude = { players: { include: { user: { select: userSummarySelect } } } } as const;

interface LockedRoom {
  id: string;
  gameId: string;
  hostId: string;
  status: string;
  maxPlayers: number;
  config: unknown;
}

/** Codes that mean a timer fired for a state that has since moved on. */
const STALE_DEADLINE_CODES = new Set<string>([ErrorCodes.STALE_STATE, ErrorCodes.SESSION_NOT_ACTIVE]);

/**
 * Game session lifecycle for any registered game: start, actions, leave,
 * deadlines, state sync, and the post-commit fan-out (sockets + platform events).
 */
export class GameSessionService {
  private readonly runtime = new GameRuntime(gameRegistry);
  private readonly timers = new KeyedTimerScheduler();
  private readonly relayHub = new RelayHub();

  /** Starts a session for every member of a lobby. `requestedBy` null = system (matchmaking). */
  /**
   * Starts a session for every room member. `requestedBy` is the host (null for
   * platform starts such as matchmaking); `everyoneReady` also requires the host
   * to be ready, as a rematch vote does.
   */
  async start(roomId: string, requestedBy: string | null, options: { everyoneReady?: boolean } = {}): Promise<{ sessionId: string }> {
    const started = await withTransaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedRoom[]>`
        SELECT "id", "gameId", "hostId", "status"::text AS "status", "maxPlayers", "config"
        FROM "GameRoom" WHERE "id" = ${roomId} FOR UPDATE`;
      const room = rows[0];
      if (!room) throw Errors.notFound('Room');
      if (room.status !== 'LOBBY') throw Errors.conflict(ErrorCodes.ROOM_IN_GAME, 'This room is not in its lobby');
      if (requestedBy && room.hostId !== requestedBy) {
        throw Errors.forbidden('Only the host can start the game', ErrorCodes.NOT_ROOM_HOST);
      }

      const definition = gameRegistry.get(room.gameId);
      const members = await tx.roomMember.findMany({
        where: { roomId },
        include: { user: { select: userSummarySelect } },
        orderBy: { seat: 'asc' },
      });
      if (members.length < definition.minPlayers) {
        throw Errors.unprocessable(
          ErrorCodes.NOT_ENOUGH_PLAYERS,
          `${definition.displayName} needs at least ${definition.minPlayers} players`,
        );
      }
      if (members.length > Math.min(definition.maxPlayers, room.maxPlayers)) {
        throw Errors.unprocessable(ErrorCodes.ROOM_FULL, 'Too many players for this game');
      }
      const needsReady = (m: { userId: string }) => options.everyoneReady || (requestedBy !== null && m.userId !== room.hostId);
      if (members.some((m) => needsReady(m) && !m.isReady)) {
        throw Errors.unprocessable(ErrorCodes.PLAYERS_NOT_READY, 'Every player must be ready');
      }

      const userIds = members.map((m) => m.userId);
      const busy = await tx.gamePlayer.findFirst({
        where: { userId: { in: userIds }, status: 'ACTIVE', session: { status: 'ACTIVE' } },
        include: { user: { select: { displayName: true } } },
      });
      if (busy) {
        throw Errors.conflict(ErrorCodes.PLAYER_IN_ANOTHER_GAME, `${busy.user.displayName} is already in another game`);
      }

      const config = parseGameConfig(definition, room.config);
      const matchNumber = (await tx.gameSession.count({ where: { roomId } })) + 1;
      const session = await tx.gameSession.create({
        data: {
          roomId,
          gameId: definition.id,
          gameVersion: definition.version,
          config: config as Prisma.InputJsonObject,
          stateVersion: 1,
          players: { create: members.map((m, seat) => ({ userId: m.userId, seat })) },
        },
      });

      const ctx = createGameContext();
      const state = definition.engine.initialize(
        {
          sessionId: session.id,
          hostId: room.hostId,
          players: members.map((m, seat) => ({ id: m.userId, seat, displayName: m.user.displayName })),
          config,
          matchNumber,
        },
        ctx,
      );
      await definition.persistence.save(tx, session.id, { previous: null, next: state, at: new Date(ctx.now) });
      await tx.gameAction.create({
        data: {
          sessionId: session.id,
          actorId: requestedBy,
          type: 'platform:session_started',
          payload: {},
          requestId: 'platform:session_started',
          resultVersion: 1,
        },
      });
      await tx.gameRoom.update({ where: { id: roomId }, data: { status: 'IN_GAME' } });
      return { session, definition, state, userIds };
    });

    const { session, definition, state, userIds } = started;
    this.scheduleDeadline(definition, session.id, state, session.stateVersion);
    const payload: SessionStartedPayload = { sessionId: session.id, roomId, gameId: definition.id };
    socketGateway.toUsers(userIds, PlatformEvents.session.started, payload);
    platformEvents.emit('session.started', { ...payload, playerIds: userIds });
    return { sessionId: session.id };
  }

  /** Applies a player action routed from the game's socket events. */
  async dispatch(command: Extract<RuntimeCommand, { kind: 'action' }>): Promise<GameActionAck> {
    const outcome = await this.runtime.execute(command);
    await this.afterCommit(outcome);
    return { version: outcome.version, duplicate: outcome.duplicate };
  }

  /** Removes a player from a running session (forfeit). Idempotent. */
  async leave(sessionId: string, userId: string): Promise<void> {
    const player = await prisma.gamePlayer.findUnique({
      where: { sessionId_userId: { sessionId, userId } },
      include: { session: { select: { status: true } } },
    });
    if (!player) throw Errors.forbidden('You are not playing in this game', ErrorCodes.NOT_A_PARTICIPANT);
    if (player.status === 'LEFT' || player.session.status !== 'ACTIVE') return;
    const outcome = await this.runtime.execute({ kind: 'leave', sessionId, requestId: `leave:${userId}`, userId });
    await this.afterCommit(outcome);
  }

  /** Forfeits the user's seat in the room's running session, if any. */
  async leaveActiveSessionInRoom(roomId: string, userId: string): Promise<void> {
    const player = await prisma.gamePlayer.findFirst({
      where: { userId, status: 'ACTIVE', session: { roomId, status: 'ACTIVE' } },
      select: { sessionId: true },
    });
    if (player) await this.leave(player.sessionId, userId);
  }

  async getSession(sessionId: string, viewerId: string): Promise<SessionDto> {
    const session = await prisma.gameSession.findUnique({ where: { id: sessionId }, include: sessionInclude });
    if (!session) throw Errors.notFound('Game session');
    if (!session.players.some((p) => p.userId === viewerId)) {
      throw Errors.forbidden('You are not part of this game', ErrorCodes.NOT_A_PARTICIPANT);
    }
    return toSessionDto(session);
  }

  async activeSessionFor(userId: string): Promise<SessionDto | null> {
    const session = await prisma.gameSession.findFirst({
      where: { status: 'ACTIVE', players: { some: { userId, status: 'ACTIVE' } } },
      include: sessionInclude,
      orderBy: { startedAt: 'desc' },
    });
    return session ? toSessionDto(session) : null;
  }

  async assertParticipant(sessionId: string, userId: string): Promise<void> {
    const count = await prisma.gamePlayer.count({ where: { sessionId, userId } });
    if (!count) throw Errors.forbidden('You are not part of this game', ErrorCodes.NOT_A_PARTICIPANT);
  }

  /** Consistent snapshot of a session's state for one viewer. */
  async getStateSync(
    sessionId: string,
    viewerId: string,
  ): Promise<{ definition: AnyGameDefinition; sync: GameStateSync<unknown, unknown> }> {
    await this.assertParticipant(sessionId, viewerId);
    const { definition, state, version } = await this.loadSnapshot(sessionId);
    return { definition, sync: buildStateSync(definition, sessionId, version, state, viewerId) };
  }

  /** Re-arms deadline timers for every running session (process start). */
  async resumeActiveSessions(): Promise<number> {
    const sessions = await prisma.gameSession.findMany({ where: { status: 'ACTIVE' }, select: { id: true, gameId: true } });
    let resumed = 0;
    for (const { id, gameId } of sessions) {
      if (!gameRegistry.has(gameId)) {
        logger.warn({ sessionId: id, gameId }, 'active session for an unregistered game');
        continue;
      }
      try {
        const { definition, state, version } = await this.loadSnapshot(id);
        this.scheduleDeadline(definition, id, state, version);
        resumed++;
      } catch (err) {
        logger.error({ err, sessionId: id }, 'failed to resume session');
      }
    }
    return resumed;
  }

  /** Fires a game's system action when its deadline is reached. */
  async fireDeadline(sessionId: string, version: number, action: { type: string }): Promise<void> {
    try {
      await this.dispatch({
        kind: 'action',
        sessionId,
        requestId: `deadline:${version}`,
        expectedVersion: version,
        actor: { kind: 'system' },
        action,
      });
    } catch (err) {
      if (err instanceof AppError && STALE_DEADLINE_CODES.has(err.code)) return;
      logger.error({ err, sessionId, version, action: action.type }, 'deadline action failed');
    }
  }

  /**
   * Accepts a relay message (e.g. a stroke) if the sender may send it now,
   * buffering it for the current canvas. Nothing is written to the database.
   */
  async relay(sessionId: string, gameId: string, event: string, playerId: string, data: unknown): Promise<boolean> {
    const entry = this.relayHub.get(sessionId) ?? (await this.loadRelay(sessionId));
    if (!entry || entry.definition.id !== gameId) return false;
    return this.relayHub.apply(sessionId, event, playerId, data);
  }

  /** The current canvas so far, for a player who joins late or reconnects. */
  async relaySnapshot(sessionId: string, viewerId: string): Promise<RelaySyncDto> {
    await this.assertParticipant(sessionId, viewerId);
    if (!this.relayHub.get(sessionId)) await this.loadRelay(sessionId);
    return this.relayHub.snapshot(sessionId);
  }

  private async loadRelay(sessionId: string) {
    const { definition, state } = await this.loadSnapshot(sessionId);
    if (!definition.relay) return undefined;
    const players = await prisma.gamePlayer.findMany({ where: { sessionId }, select: { userId: true } });
    this.relayHub.onState(definition, sessionId, state, players.map((p) => p.userId), definition.engine.isComplete(state));
    return this.relayHub.get(sessionId);
  }

  /** Hands a closed canvas back to its game as a system action (e.g. to save the drawing). */
  private archiveCanvas(definition: AnyGameDefinition, sessionId: string, state: unknown, participantIds: readonly string[], finished: boolean): void {
    const closed = this.relayHub.onState(definition, sessionId, state, participantIds, finished);
    const action = closed && definition.relay?.archive?.(closed.key, closed.messages);
    if (!closed || !action) return;
    void this.dispatch({ kind: 'action', sessionId, requestId: `relay:${closed.key}`, actor: { kind: 'system' }, action }).catch((err) => {
      if (!(err instanceof AppError && STALE_DEADLINE_CODES.has(err.code))) logger.error({ err, sessionId }, 'saving relay canvas failed');
    });
  }

  stopTimers(): void {
    this.timers.cancelAll();
  }

  private async loadSnapshot(sessionId: string) {
    return prisma.$transaction(
      async (tx) => {
        const session = await tx.gameSession.findUnique({ where: { id: sessionId } });
        if (!session) throw Errors.notFound('Game session');
        const definition = gameRegistry.get(session.gameId);
        const state = definition.engine.restoreState(await definition.persistence.load(tx, sessionId));
        return { definition, state, version: session.stateVersion };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private scheduleDeadline(definition: AnyGameDefinition, sessionId: string, state: unknown, version: number): void {
    const deadline = definition.engine.getNextDeadline?.(state) ?? null;
    if (!deadline) {
      this.timers.cancel(sessionId);
      return;
    }
    this.timers.schedule(sessionId, deadline.at, () => this.fireDeadline(sessionId, version, deadline.action));
  }

  /** Post-commit fan-out. Never runs for rolled-back work. */
  private async afterCommit(outcome: RuntimeOutcome): Promise<void> {
    const { definition, session, version, state, participantIds } = outcome;
    if (outcome.duplicate) return;

    publishGameEvents(definition, session.id, version, state, outcome.events);
    publishStateSync(definition, session.id, version, state, participantIds);
    if (definition.relay) this.archiveCanvas(definition, session.id, state, participantIds, Boolean(outcome.results));

    if (outcome.command.kind === 'leave') {
      const payload: SessionPlayerLeftPayload = { sessionId: session.id, userId: outcome.command.userId };
      socketGateway.toUsers(participantIds, PlatformEvents.session.playerLeft, payload);
      platformEvents.emit('session.playerLeft', {
        sessionId: session.id,
        roomId: session.roomId,
        gameId: session.gameId,
        userId: outcome.command.userId,
      });
    }

    if (!outcome.results) {
      this.scheduleDeadline(definition, session.id, state, version);
      return;
    }

    this.timers.cancel(session.id);
    const { results } = outcome;
    const users = await prisma.user.findMany({
      where: { id: { in: results.standings.map((s) => s.playerId) } },
      select: userSummarySelect,
    });
    const byId = new Map(users.map((u) => [u.id, toUserSummary(u)]));
    const ended: SessionEndedPayload = {
      sessionId: session.id,
      roomId: session.roomId,
      gameId: session.gameId,
      endReason: results.endReason,
      standings: results.standings.map((s) => ({
        user: byId.get(s.playerId)!,
        placement: s.placement,
        outcome: s.outcome,
        score: s.score,
        stats: { ...(s.stats ?? {}) },
      })),
    };
    socketGateway.toUsers(participantIds, PlatformEvents.session.ended, ended);
    platformEvents.emit('session.ended', {
      sessionId: session.id,
      roomId: session.roomId,
      gameId: session.gameId,
      endReason: results.endReason,
      standings: results.standings,
    });
  }
}

export const gameSessionService = new GameSessionService();
