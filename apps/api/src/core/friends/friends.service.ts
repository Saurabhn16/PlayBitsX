import {
  ErrorCodes,
  PlatformEvents,
  type FriendRequestDto,
  type FriendsOverviewDto,
  type UserSummary,
} from '@bitlobby/contracts';
import { isUniqueViolation, prisma } from '../../infrastructure/database/prisma';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { Errors } from '../../shared/errors/app-error';
import { pairKey } from '../../shared/utilities/pair-key';
import { blocksService } from '../blocks/blocks.service';
import { platformEvents } from '../events/platform-events';
import { notificationsService } from '../notifications/notifications.service';
import { presenceService } from '../presence/presence.service';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';

const withUsers = {
  requester: { select: userSummarySelect },
  addressee: { select: userSummarySelect },
} as const;

function toRequestDto(f: {
  id: string;
  createdAt: Date;
  requester: UserSummary;
  addressee: UserSummary;
}): FriendRequestDto {
  return {
    id: f.id,
    from: toUserSummary(f.requester),
    to: toUserSummary(f.addressee),
    createdAt: f.createdAt.toISOString(),
  };
}

export const friendsService = {
  async overview(userId: string): Promise<FriendsOverviewDto> {
    const rows = await prisma.friendship.findMany({
      where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
      include: withUsers,
      orderBy: { createdAt: 'desc' },
    });
    const overview: FriendsOverviewDto = { friends: [], incoming: [], outgoing: [] };
    for (const row of rows) {
      if (row.status === 'ACCEPTED') {
        const other = row.requesterId === userId ? row.addressee : row.requester;
        overview.friends.push({
          user: toUserSummary(other),
          since: (row.respondedAt ?? row.createdAt).toISOString(),
          presence: presenceService.statusOf(other.id),
        });
      } else if (row.addresseeId === userId) {
        overview.incoming.push(toRequestDto(row));
      } else {
        overview.outgoing.push(toRequestDto(row));
      }
    }
    overview.friends.sort((a, b) => a.user.displayName.localeCompare(b.user.displayName));
    return overview;
  },

  async friendIds(userId: string): Promise<string[]> {
    const rows = await prisma.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [{ requesterId: userId }, { addresseeId: userId }] },
      select: { requesterId: true, addresseeId: true },
    });
    return rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId));
  },

  async areFriends(a: string, b: string): Promise<boolean> {
    const row = await prisma.friendship.findUnique({ where: { pairKey: pairKey(a, b) }, select: { status: true } });
    return row?.status === 'ACCEPTED';
  },

  /** Sends a request; if the other user already asked us, accepts it instead. */
  async request(userId: string, username: string): Promise<FriendRequestDto | { accepted: true }> {
    const target = await prisma.user.findUnique({ where: { username: username.toLowerCase() }, select: { id: true } });
    if (!target) throw Errors.notFound('User');
    if (target.id === userId) throw Errors.validation('You cannot befriend yourself');
    await blocksService.assertNoneBetween(userId, target.id);

    const existing = await prisma.friendship.findUnique({ where: { pairKey: pairKey(userId, target.id) } });
    if (existing?.status === 'ACCEPTED') throw Errors.conflict(ErrorCodes.ALREADY_FRIENDS, 'You are already friends');
    if (existing && existing.addresseeId === userId) {
      await this.accept(userId, existing.id);
      return { accepted: true };
    }
    if (existing) throw Errors.conflict(ErrorCodes.CONFLICT, 'Friend request already sent');

    try {
      const created = await prisma.friendship.create({
        data: { requesterId: userId, addresseeId: target.id, pairKey: pairKey(userId, target.id) },
        include: withUsers,
      });
      const dto = toRequestDto(created);
      socketGateway.toUser(target.id, PlatformEvents.friend.requestReceived, dto);
      await notificationsService.notify(target.id, {
        type: 'FRIEND_REQUEST',
        title: 'New friend request',
        body: `${dto.from.displayName} wants to be friends`,
        data: { requestId: dto.id, fromUserId: userId },
      });
      return dto;
    } catch (err) {
      if (isUniqueViolation(err)) throw Errors.conflict(ErrorCodes.CONFLICT, 'Friend request already exists');
      throw err;
    }
  },

  async accept(userId: string, requestId: string): Promise<void> {
    const request = await prisma.friendship.findUnique({ where: { id: requestId }, include: withUsers });
    if (!request || request.addresseeId !== userId || request.status !== 'PENDING') {
      throw Errors.notFound('Friend request');
    }
    await prisma.friendship.update({
      where: { id: requestId },
      data: { status: 'ACCEPTED', respondedAt: new Date() },
    });
    const accepter = toUserSummary(request.addressee);
    const requester = toUserSummary(request.requester);
    socketGateway.toUser(request.requesterId, PlatformEvents.friend.requestAccepted, {
      user: accepter,
      presence: presenceService.statusOf(userId),
    });
    socketGateway.toUser(userId, PlatformEvents.friend.requestAccepted, {
      user: requester,
      presence: presenceService.statusOf(request.requesterId),
    });
    await notificationsService.notify(request.requesterId, {
      type: 'FRIEND_ACCEPTED',
      title: 'Friend request accepted',
      body: `${accepter.displayName} accepted your friend request`,
      data: { userId },
    });
  },

  /** Declines an incoming request or cancels an outgoing one. */
  async dismiss(userId: string, requestId: string): Promise<void> {
    const result = await prisma.friendship.deleteMany({
      where: { id: requestId, status: 'PENDING', OR: [{ addresseeId: userId }, { requesterId: userId }] },
    });
    if (result.count === 0) throw Errors.notFound('Friend request');
  },

  async remove(userId: string, friendId: string): Promise<void> {
    const result = await prisma.friendship.deleteMany({
      where: { pairKey: pairKey(userId, friendId), status: 'ACCEPTED' },
    });
    if (result.count === 0) throw Errors.notFound('Friendship');
    socketGateway.toUser(friendId, PlatformEvents.friend.removed, { userId });
    socketGateway.toUser(userId, PlatformEvents.friend.removed, { userId: friendId });
  },
};

/** Friends see each other's presence changes. */
export function registerFriendsSubscribers(): void {
  platformEvents.on('presence.changed', async ({ userId, status }) => {
    const friendIds = await friendsService.friendIds(userId);
    socketGateway.toUsers(friendIds, PlatformEvents.presence.update, { userId, status });
  });
}
