import { ErrorCodes, PlatformEvents, type InvitationDto } from '@bitlobby/contracts';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { Errors } from '../../shared/errors/app-error';
import { platformEvents } from '../events/platform-events';
import { friendsService } from '../friends/friends.service';
import { requireGame } from '../game-registry/game-registry';
import { notificationsService } from '../notifications/notifications.service';
import { roomsService } from '../rooms/rooms.service';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';

const INVITATION_TTL_MS = 15 * 60 * 1000;

const invitationInclude = {
  room: { select: { code: true, name: true } },
  inviter: { select: userSummarySelect },
  invitee: { select: userSummarySelect },
} as const satisfies Prisma.GameInvitationInclude;

type InvitationRow = Prisma.GameInvitationGetPayload<{ include: typeof invitationInclude }>;

function toDto(i: InvitationRow): InvitationDto {
  return {
    id: i.id,
    roomId: i.roomId,
    roomCode: i.room.code,
    roomName: i.room.name,
    gameId: i.gameId,
    inviter: toUserSummary(i.inviter),
    invitee: toUserSummary(i.invitee),
    status: i.status,
    createdAt: i.createdAt.toISOString(),
    expiresAt: i.expiresAt.toISOString(),
  };
}

function emitUpdate(dto: InvitationDto): void {
  socketGateway.toUsers([dto.inviter.id, dto.invitee.id], PlatformEvents.invitation.updated, dto);
}

async function findPending(invitationId: string): Promise<InvitationRow> {
  const invitation = await prisma.gameInvitation.findUnique({ where: { id: invitationId }, include: invitationInclude });
  if (!invitation) throw Errors.notFound('Invitation');
  if (invitation.status === 'PENDING' && invitation.expiresAt < new Date()) {
    await prisma.gameInvitation.update({ where: { id: invitationId }, data: { status: 'EXPIRED' } });
    throw Errors.conflict(ErrorCodes.INVITATION_NOT_PENDING, 'This invitation has expired');
  }
  if (invitation.status !== 'PENDING') {
    throw Errors.conflict(ErrorCodes.INVITATION_NOT_PENDING, `This invitation was ${invitation.status.toLowerCase()}`);
  }
  return invitation;
}

/** Game invitations work for any game whose definition supports them. */
export const invitationsService = {
  async create(inviterId: string, roomId: string, inviteeId: string): Promise<InvitationDto> {
    const room = await roomsService.get(roomId, inviterId);
    if (!room.members.some((m) => m.user.id === inviterId)) {
      throw Errors.forbidden('Join the room before inviting', ErrorCodes.NOT_ROOM_MEMBER);
    }
    const definition = requireGame(room.gameId);
    if (!definition.supportedFeatures.invitations) {
      throw Errors.unprocessable(ErrorCodes.FEATURE_NOT_SUPPORTED, `${definition.displayName} does not support invitations`);
    }
    if (room.status !== 'LOBBY') throw Errors.conflict(ErrorCodes.ROOM_IN_GAME, 'Invite players from the lobby');
    if (room.members.length >= room.maxPlayers) throw Errors.conflict(ErrorCodes.ROOM_FULL, 'This room is full');
    if (room.members.some((m) => m.user.id === inviteeId)) throw Errors.validation('That player is already here');
    if (!(await friendsService.areFriends(inviterId, inviteeId))) {
      throw Errors.forbidden('You can only invite friends', ErrorCodes.NOT_FRIENDS);
    }

    const existing = await prisma.gameInvitation.findFirst({
      where: { roomId, inviteeId, status: 'PENDING', expiresAt: { gt: new Date() } },
      include: invitationInclude,
    });
    if (existing) return toDto(existing);

    const created = await prisma.gameInvitation.create({
      data: { roomId, gameId: room.gameId, inviterId, inviteeId, expiresAt: new Date(Date.now() + INVITATION_TTL_MS) },
      include: invitationInclude,
    });
    const dto = toDto(created);
    socketGateway.toUser(inviteeId, PlatformEvents.invitation.received, dto);
    await notificationsService.notify(inviteeId, {
      type: 'GAME_INVITATION',
      title: `${definition.displayName} invitation`,
      body: `${dto.inviter.displayName} invited you to "${dto.roomName}"`,
      data: { invitationId: dto.id, roomId, gameId: room.gameId },
    });
    return dto;
  },

  async listIncoming(userId: string): Promise<InvitationDto[]> {
    const rows = await prisma.gameInvitation.findMany({
      where: { inviteeId: userId, status: 'PENDING', expiresAt: { gt: new Date() } },
      include: invitationInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toDto);
  },

  async accept(userId: string, invitationId: string): Promise<{ roomId: string }> {
    const invitation = await findPending(invitationId);
    if (invitation.inviteeId !== userId) throw Errors.notFound('Invitation');
    await roomsService.join(userId, invitation.roomId);
    const updated = await prisma.gameInvitation.update({
      where: { id: invitationId },
      data: { status: 'ACCEPTED', respondedAt: new Date() },
      include: invitationInclude,
    });
    emitUpdate(toDto(updated));
    return { roomId: invitation.roomId };
  },

  async decline(userId: string, invitationId: string): Promise<void> {
    const invitation = await findPending(invitationId);
    if (invitation.inviteeId !== userId) throw Errors.notFound('Invitation');
    const updated = await prisma.gameInvitation.update({
      where: { id: invitationId },
      data: { status: 'DECLINED', respondedAt: new Date() },
      include: invitationInclude,
    });
    emitUpdate(toDto(updated));
  },

  async cancel(userId: string, invitationId: string): Promise<void> {
    const invitation = await findPending(invitationId);
    if (invitation.inviterId !== userId) throw Errors.notFound('Invitation');
    const updated = await prisma.gameInvitation.update({
      where: { id: invitationId },
      data: { status: 'CANCELLED', respondedAt: new Date() },
      include: invitationInclude,
    });
    emitUpdate(toDto(updated));
  },

  /** Blocking someone voids pending invitations between the two. */
  async cancelBetween(a: string, b: string): Promise<void> {
    const rows = await prisma.gameInvitation.findMany({
      where: {
        status: 'PENDING',
        OR: [
          { inviterId: a, inviteeId: b },
          { inviterId: b, inviteeId: a },
        ],
      },
      select: { id: true },
    });
    for (const { id } of rows) {
      const updated = await prisma.gameInvitation.update({
        where: { id },
        data: { status: 'CANCELLED', respondedAt: new Date() },
        include: invitationInclude,
      });
      emitUpdate(toDto(updated));
    }
  },

  /** Periodic sweep (see main.ts). */
  async expireStale(): Promise<number> {
    const result = await prisma.gameInvitation.updateMany({
      where: { status: 'PENDING', expiresAt: { lt: new Date() } },
      data: { status: 'EXPIRED' },
    });
    return result.count;
  },
};

export function registerInvitationSubscribers(): void {
  platformEvents.on('user.blocked', ({ blockerId, blockedId }) => invitationsService.cancelBetween(blockerId, blockedId));
}
