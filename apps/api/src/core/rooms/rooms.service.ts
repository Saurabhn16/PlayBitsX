import {
  ErrorCodes,
  PlatformEvents,
  type CreateRoomInput,
  type RematchDeclinedPayload,
  type RematchResultDto,
  type RoomDto,
  type RoomListItemDto,
  type UpdateRoomSettingsInput,
} from '@bitlobby/contracts';
import type { AnyGameDefinition } from '@bitlobby/game-sdk';
import { isUniqueViolation, prisma, withTransaction, type DbTransaction, type Prisma } from '../../infrastructure/database/prisma';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { channels } from '../../shared/constants/channels';
import { AppError, Errors } from '../../shared/errors/app-error';
import { randomCode } from '../../shared/utilities/random';
import { platformEvents } from '../events/platform-events';
import { parseGameConfig, requireGame } from '../game-registry/game-registry';
import { gameSessionService } from '../game-sessions/game-session.service';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';

const roomInclude = {
  members: { include: { user: { select: userSummarySelect } }, orderBy: { seat: 'asc' } },
  sessions: { where: { status: 'ACTIVE' }, select: { id: true }, take: 1 },
} as const satisfies Prisma.GameRoomInclude;

type RoomWithMembers = Prisma.GameRoomGetPayload<{ include: typeof roomInclude }>;

interface LockedRoom {
  id: string;
  gameId: string;
  hostId: string;
  status: string;
  maxPlayers: number;
}

function toRoomDto(room: RoomWithMembers): RoomDto {
  const definition = requireGame(room.gameId);
  return {
    id: room.id,
    code: room.code,
    gameId: room.gameId,
    name: room.name,
    hostId: room.hostId,
    status: room.status,
    visibility: room.visibility,
    origin: room.origin,
    minPlayers: definition.minPlayers,
    maxPlayers: room.maxPlayers,
    config: room.config as Record<string, unknown>,
    members: room.members.map((m) => ({
      user: toUserSummary(m.user),
      seat: m.seat,
      isReady: m.isReady,
      isHost: m.userId === room.hostId,
      joinedAt: m.joinedAt.toISOString(),
    })),
    activeSessionId: room.sessions[0]?.id ?? null,
    createdAt: room.createdAt.toISOString(),
  };
}

async function lockRoom(tx: DbTransaction, roomId: string): Promise<LockedRoom> {
  const rows = await tx.$queryRaw<LockedRoom[]>`
    SELECT "id", "gameId", "hostId", "status"::text AS "status", "maxPlayers"
    FROM "GameRoom" WHERE "id" = ${roomId} FOR UPDATE`;
  const room = rows[0];
  if (!room) throw Errors.notFound('Room');
  return room;
}

async function activeSessionOf(db: DbTransaction | typeof prisma, roomId: string): Promise<string | null> {
  const session = await db.gameSession.findFirst({ where: { roomId, status: 'ACTIVE' }, select: { id: true } });
  return session?.id ?? null;
}

function resolveMaxPlayers(definition: AnyGameDefinition, requested: number | undefined): number {
  const max = requested ?? definition.maxPlayers;
  if (max < definition.minPlayers || max > definition.maxPlayers) {
    throw Errors.validation(
      `${definition.displayName} supports ${definition.minPlayers}–${definition.maxPlayers} players`,
    );
  }
  return max;
}

function firstFreeSeat(taken: number[], maxPlayers: number): number {
  const used = new Set(taken);
  for (let seat = 0; seat < maxPlayers; seat++) if (!used.has(seat)) return seat;
  return -1;
}

async function createWithUniqueCode<T>(create: (code: string) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await create(randomCode(6));
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  throw new Error('Could not allocate a unique room code');
}

class RoomsService {
  async getDto(roomId: string): Promise<RoomDto> {
    const room = await prisma.gameRoom.findUnique({ where: { id: roomId }, include: roomInclude });
    if (!room) throw Errors.notFound('Room');
    return toRoomDto(room);
  }

  async get(roomId: string, viewerId: string): Promise<RoomDto> {
    const dto = await this.getDto(roomId);
    const isMember = dto.members.some((m) => m.user.id === viewerId);
    if (!isMember && dto.visibility !== 'PUBLIC') {
      throw Errors.forbidden('You are not in this room', ErrorCodes.NOT_ROOM_MEMBER);
    }
    return dto;
  }

  async assertMember(roomId: string, userId: string): Promise<void> {
    const count = await prisma.roomMember.count({ where: { roomId, userId } });
    if (!count) throw Errors.forbidden('You are not in this room', ErrorCodes.NOT_ROOM_MEMBER);
  }

  async create(hostId: string, input: CreateRoomInput): Promise<RoomDto> {
    const definition = requireGame(input.gameId);
    const maxPlayers = resolveMaxPlayers(definition, input.maxPlayers);
    const config = parseGameConfig(definition, input.config);
    const host = await prisma.user.findUnique({ where: { id: hostId }, select: { displayName: true } });
    if (!host) throw Errors.unauthorized();

    const room = await createWithUniqueCode((code) =>
      prisma.gameRoom.create({
        data: {
          code,
          gameId: definition.id,
          name: input.name ?? `${host.displayName}'s ${definition.displayName}`,
          hostId,
          visibility: input.visibility,
          maxPlayers,
          config: config as Prisma.InputJsonObject,
          members: { create: { userId: hostId, seat: 0, isReady: true } },
        },
        include: roomInclude,
      }),
    );
    return toRoomDto(room);
  }

  /** Private room pre-filled with matched players, everyone ready. */
  async createMatchmade(gameId: string, userIds: readonly string[]): Promise<RoomDto> {
    const definition = requireGame(gameId);
    const room = await createWithUniqueCode((code) =>
      prisma.gameRoom.create({
        data: {
          code,
          gameId,
          name: `Quick ${definition.displayName} match`,
          hostId: userIds[0]!,
          visibility: 'PRIVATE',
          origin: 'MATCHMAKING',
          maxPlayers: userIds.length,
          config: parseGameConfig(definition, {}) as Prisma.InputJsonObject,
          members: { create: userIds.map((userId, seat) => ({ userId, seat, isReady: true })) },
        },
        include: roomInclude,
      }),
    );
    return toRoomDto(room);
  }

  async listPublic(gameId: string | undefined): Promise<RoomListItemDto[]> {
    const rooms = await prisma.gameRoom.findMany({
      where: { status: 'LOBBY', visibility: 'PUBLIC', ...(gameId ? { gameId } : {}) },
      include: { host: { select: userSummarySelect }, _count: { select: { members: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rooms
      .filter((r) => r._count.members < r.maxPlayers)
      .map((r) => ({
        id: r.id,
        code: r.code,
        gameId: r.gameId,
        name: r.name,
        host: toUserSummary(r.host),
        playerCount: r._count.members,
        maxPlayers: r.maxPlayers,
        createdAt: r.createdAt.toISOString(),
      }));
  }

  async listMine(userId: string): Promise<RoomDto[]> {
    const rooms = await prisma.gameRoom.findMany({
      where: { status: { not: 'CLOSED' }, members: { some: { userId } } },
      include: roomInclude,
      orderBy: { updatedAt: 'desc' },
    });
    return rooms.map(toRoomDto);
  }

  async joinByCode(userId: string, code: string): Promise<RoomDto> {
    const room = await prisma.gameRoom.findUnique({ where: { code }, select: { id: true } });
    if (!room) throw Errors.notFound('Room');
    return this.join(userId, room.id);
  }

  /** Idempotent for existing members. Seat and capacity are checked under a row lock. */
  async join(userId: string, roomId: string): Promise<RoomDto> {
    const joined = await withTransaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      const members = await tx.roomMember.findMany({ where: { roomId }, select: { userId: true, seat: true } });
      if (members.some((m) => m.userId === userId)) return false;
      if (room.status === 'CLOSED') throw Errors.conflict(ErrorCodes.ROOM_CLOSED, 'This room is closed');
      if (room.status === 'IN_GAME') throw Errors.conflict(ErrorCodes.ROOM_IN_GAME, 'A game is in progress');
      const seat = firstFreeSeat(
        members.map((m) => m.seat),
        room.maxPlayers,
      );
      if (members.length >= room.maxPlayers || seat < 0) throw Errors.conflict(ErrorCodes.ROOM_FULL, 'This room is full');
      await tx.roomMember.create({ data: { roomId, userId, seat } });
      return true;
    });
    if (joined) this.changed(roomId);
    return this.getDto(roomId);
  }

  /** Leaving during a game forfeits the seat first. The last member closes the room. */
  async leave(userId: string, roomId: string): Promise<void> {
    await gameSessionService.leaveActiveSessionInRoom(roomId, userId);
    const result = await withTransaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      const removed = await tx.roomMember.deleteMany({ where: { roomId, userId } });
      if (removed.count === 0) return { left: false, closed: false };
      const remaining = await tx.roomMember.findMany({ where: { roomId }, orderBy: { joinedAt: 'asc' } });
      if (remaining.length === 0) {
        await tx.gameRoom.update({ where: { id: roomId }, data: { status: 'CLOSED', closedAt: new Date() } });
        await tx.gameInvitation.updateMany({
          where: { roomId, status: 'PENDING' },
          data: { status: 'CANCELLED', respondedAt: new Date() },
        });
      } else if (room.hostId === userId) {
        await tx.gameRoom.update({ where: { id: roomId }, data: { hostId: remaining[0]!.userId } });
        await tx.roomMember.update({ where: { id: remaining[0]!.id }, data: { isReady: true } });
      }
      return { left: true, closed: remaining.length === 0 };
    });
    socketGateway.leaveUser(userId, channels.room(roomId));
    if (result.left) {
      platformEvents.emit('room.memberRemoved', { roomId, userId, reason: 'LEFT', roomClosed: result.closed });
      this.changed(roomId);
    }
  }

  async setReady(userId: string, roomId: string, ready: boolean): Promise<RoomDto> {
    const result = await prisma.roomMember.updateMany({
      where: { roomId, userId, room: { status: 'LOBBY' } },
      data: { isReady: ready },
    });
    if (result.count === 0) {
      await this.assertMember(roomId, userId);
      throw Errors.conflict(ErrorCodes.ROOM_IN_GAME, 'The room is not in its lobby');
    }
    this.changed(roomId);
    return this.getDto(roomId);
  }

  async updateSettings(userId: string, roomId: string, input: UpdateRoomSettingsInput): Promise<RoomDto> {
    await withTransaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      if (room.hostId !== userId) throw Errors.forbidden('Only the host can change settings', ErrorCodes.NOT_ROOM_HOST);
      if (room.status !== 'LOBBY') throw Errors.conflict(ErrorCodes.ROOM_IN_GAME, 'Settings are locked during a game');
      const definition = requireGame(room.gameId);
      const data: Prisma.GameRoomUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.visibility !== undefined) data.visibility = input.visibility;
      if (input.maxPlayers !== undefined) {
        const memberCount = await tx.roomMember.count({ where: { roomId } });
        data.maxPlayers = resolveMaxPlayers(definition, input.maxPlayers);
        if (memberCount > input.maxPlayers) throw Errors.validation('More players are already in the room');
      }
      if (input.config !== undefined) {
        const current = await tx.gameRoom.findUniqueOrThrow({ where: { id: roomId }, select: { config: true } });
        data.config = parseGameConfig(definition, {
          ...(current.config as Record<string, unknown>),
          ...input.config,
        }) as Prisma.InputJsonObject;
      }
      await tx.gameRoom.update({ where: { id: roomId }, data });
      // Changing the rules un-readies everyone else.
      await tx.roomMember.updateMany({ where: { roomId, userId: { not: userId } }, data: { isReady: false } });
    });
    this.changed(roomId);
    return this.getDto(roomId);
  }

  async kick(hostId: string, roomId: string, userId: string): Promise<RoomDto> {
    if (hostId === userId) throw Errors.validation('You cannot kick yourself');
    await withTransaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      if (room.hostId !== hostId) throw Errors.forbidden('Only the host can kick players', ErrorCodes.NOT_ROOM_HOST);
      if (room.status !== 'LOBBY') throw Errors.conflict(ErrorCodes.ROOM_IN_GAME, 'You cannot kick during a game');
      const removed = await tx.roomMember.deleteMany({ where: { roomId, userId } });
      if (removed.count === 0) throw Errors.notFound('Player');
    });
    socketGateway.leaveUser(userId, channels.room(roomId));
    socketGateway.toUser(userId, PlatformEvents.room.kicked, { roomId });
    platformEvents.emit('room.memberRemoved', { roomId, userId, reason: 'KICKED', roomClosed: false });
    this.changed(roomId);
    return this.getDto(roomId);
  }

  start(userId: string, roomId: string): Promise<{ sessionId: string }> {
    return gameSessionService.start(roomId, userId);
  }

  /**
   * A rematch vote after a game: marks the player ready and, once every member
   * of the room has voted, starts the next session with the same settings.
   * Voting again after the rematch started returns that session.
   */
  async rematch(userId: string, roomId: string): Promise<RematchResultDto> {
    const vote = await withTransaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      const definition = requireGame(room.gameId);
      if (!definition.supportedFeatures.rematch) {
        throw Errors.unprocessable(ErrorCodes.FEATURE_NOT_SUPPORTED, `${definition.displayName} has no rematch`);
      }
      const member = await tx.roomMember.count({ where: { roomId, userId } });
      if (!member) throw Errors.forbidden('You are not in this room', ErrorCodes.NOT_ROOM_MEMBER);
      if (room.status === 'CLOSED') throw Errors.conflict(ErrorCodes.ROOM_CLOSED, 'This room is closed');
      if (room.status === 'IN_GAME') return { activeSessionId: await activeSessionOf(tx, roomId) };
      await tx.roomMember.updateMany({ where: { roomId, userId }, data: { isReady: true } });
      const members = await tx.roomMember.findMany({ where: { roomId }, select: { isReady: true } });
      return { everyoneVoted: members.length >= definition.minPlayers && members.every((m) => m.isReady) };
    });

    if ('activeSessionId' in vote) {
      if (vote.activeSessionId) return { status: 'started', sessionId: vote.activeSessionId };
      throw Errors.conflict(ErrorCodes.ROOM_IN_GAME, 'A game is in progress');
    }
    if (vote.everyoneVoted) {
      try {
        return { status: 'started', ...(await gameSessionService.start(roomId, null, { everyoneReady: true })) };
      } catch (err) {
        // Someone else's vote (or the host) started it first.
        if (!(err instanceof AppError) || err.code !== ErrorCodes.ROOM_IN_GAME) throw err;
        const sessionId = await activeSessionOf(prisma, roomId);
        if (sessionId) return { status: 'started', sessionId };
        throw err;
      }
    }
    this.changed(roomId);
    return { status: 'waiting', room: await this.getDto(roomId) };
  }

  /** Declining a rematch clears every vote and sends the whole room back to its lobby. */
  async declineRematch(userId: string, roomId: string): Promise<RoomDto> {
    await withTransaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      const member = await tx.roomMember.count({ where: { roomId, userId } });
      if (!member) throw Errors.forbidden('You are not in this room', ErrorCodes.NOT_ROOM_MEMBER);
      if (room.status !== 'LOBBY') throw Errors.conflict(ErrorCodes.ROOM_IN_GAME, 'The room is not in its lobby');
      await tx.roomMember.updateMany({ where: { roomId }, data: { isReady: false } });
    });
    const payload: RematchDeclinedPayload = { roomId, userId };
    socketGateway.toChannel(channels.room(roomId), PlatformEvents.room.rematchDeclined, payload);
    this.changed(roomId);
    return this.getDto(roomId);
  }

  private changed(roomId: string): void {
    platformEvents.emit('room.changed', { roomId });
  }
}

export const roomsService = new RoomsService();

/** Keeps every subscriber of a room channel up to date. */
export function registerRoomSubscribers(): void {
  const broadcast = async (roomId: string) => {
    const dto = await roomsService.getDto(roomId);
    socketGateway.toChannel(channels.room(roomId), PlatformEvents.room.updated, dto);
  };
  platformEvents.on('room.changed', ({ roomId }) => broadcast(roomId));
  platformEvents.on('session.started', ({ roomId }) => broadcast(roomId));
  platformEvents.on('session.ended', ({ roomId }) => broadcast(roomId));
}
