import {
  ErrorCodes,
  PlatformEvents,
  type CallConfigDto,
  type CallEndedReason,
  type CallParticipantMetadata,
  type CallStateDto,
  type CallTokenDto,
} from '@bitlobby/contracts';
import { prisma } from '../../infrastructure/database/prisma';
import { livekit, type LivekitAdmin } from '../../infrastructure/livekit/livekit';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { channels } from '../../shared/constants/channels';
import { AppError, Errors } from '../../shared/errors/app-error';
import { platformEvents } from '../events/platform-events';

/** One LiveKit room per game room; the name is derived server-side only. */
export const callRoomName = (roomId: string) => `bitlobby-room-${roomId}`;

/**
 * Audio/video calls scoped to a game room. Media flows through LiveKit; this
 * service authorizes access (authenticated room member, room open), issues
 * short-lived tokens, tracks who is in each call for room members who have not
 * joined yet, and evicts users from LiveKit when they leave the room.
 * It never touches game sessions or game state.
 */
class CallsService {
  /** roomId → userId → sockets that announced being in the call. */
  private readonly inCall = new Map<string, Map<string, Set<string>>>();
  /** socketId → roomIds, for disconnect cleanup. */
  private readonly socketRooms = new Map<string, Set<string>>();
  private admin: LivekitAdmin = livekit.admin;

  /** Tests replace the LiveKit admin client. */
  setAdmin(admin: LivekitAdmin): void {
    this.admin = admin;
  }

  config(): CallConfigDto {
    return { enabled: livekit.enabled };
  }

  async issueToken(userId: string, roomId: string): Promise<CallTokenDto> {
    if (!livekit.enabled) throw new AppError(503, ErrorCodes.CALLS_DISABLED, 'Voice and video calls are not configured on this server');
    await this.assertCanJoin(userId, roomId);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { displayName: true, username: true, avatarColor: true },
    });
    const metadata: CallParticipantMetadata = { username: user.username, avatarColor: user.avatarColor };
    const roomName = callRoomName(roomId);
    const issued = await livekit.createToken({ roomName, identity: userId, name: user.displayName, metadata: JSON.stringify(metadata) });
    return { url: issued.url, token: issued.token, roomName, identity: userId, expiresAt: issued.expiresAt.toISOString() };
  }

  /** The room must exist, be open, and the user must be a member. */
  async assertCanJoin(userId: string, roomId: string): Promise<void> {
    const room = await prisma.gameRoom.findUnique({
      where: { id: roomId },
      select: { status: true, members: { where: { userId }, select: { id: true } } },
    });
    if (!room) throw Errors.notFound('Room');
    if (room.status === 'CLOSED') throw Errors.conflict(ErrorCodes.ROOM_CLOSED, 'This room is closed, so its call has ended');
    if (room.members.length === 0) throw Errors.forbidden('Only players in this room can join its call', ErrorCodes.NOT_ROOM_MEMBER);
  }

  state(roomId: string): CallStateDto {
    return { roomId, participantIds: [...(this.inCall.get(roomId)?.keys() ?? [])] };
  }

  async status(userId: string, roomId: string): Promise<CallStateDto> {
    await this.assertCanJoin(userId, roomId);
    return this.state(roomId);
  }

  /** Idempotent: repeated joins from the same socket change nothing. */
  async join(userId: string, socketId: string, roomId: string): Promise<CallStateDto> {
    await this.assertCanJoin(userId, roomId);
    const users = this.inCall.get(roomId) ?? new Map<string, Set<string>>();
    this.inCall.set(roomId, users);
    const sockets = users.get(userId) ?? new Set<string>();
    const changed = sockets.size === 0;
    sockets.add(socketId);
    users.set(userId, sockets);
    const rooms = this.socketRooms.get(socketId) ?? new Set<string>();
    rooms.add(roomId);
    this.socketRooms.set(socketId, rooms);
    if (changed) this.broadcast(roomId);
    return this.state(roomId);
  }

  leave(userId: string, socketId: string, roomId: string): CallStateDto {
    this.socketRooms.get(socketId)?.delete(roomId);
    const sockets = this.inCall.get(roomId)?.get(userId);
    if (sockets?.delete(socketId) && sockets.size === 0) this.dropUser(roomId, userId);
    return this.state(roomId);
  }

  disconnect(userId: string, socketId: string): void {
    const rooms = this.socketRooms.get(socketId);
    this.socketRooms.delete(socketId);
    for (const roomId of rooms ?? []) {
      const sockets = this.inCall.get(roomId)?.get(userId);
      if (sockets?.delete(socketId) && sockets.size === 0) this.dropUser(roomId, userId);
    }
  }

  /** Evicts a user who is no longer in the room, from our state and from LiveKit. */
  async removeFromCall(roomId: string, userId: string, reason: CallEndedReason): Promise<void> {
    const sockets = this.inCall.get(roomId)?.get(userId);
    for (const socketId of sockets ?? []) this.socketRooms.get(socketId)?.delete(roomId);
    if (sockets) this.dropUser(roomId, userId);
    socketGateway.toUser(userId, PlatformEvents.call.ended, { roomId, reason });
    await this.admin.removeParticipant(callRoomName(roomId), userId);
  }

  async closeCall(roomId: string): Promise<void> {
    const users = [...(this.inCall.get(roomId)?.keys() ?? [])];
    await Promise.all(users.map((userId) => this.removeFromCall(roomId, userId, 'ROOM_CLOSED')));
    this.inCall.delete(roomId);
    await this.admin.deleteRoom(callRoomName(roomId));
  }

  /** Clears in-memory state (tests). */
  reset(): void {
    this.inCall.clear();
    this.socketRooms.clear();
  }

  private dropUser(roomId: string, userId: string): void {
    const users = this.inCall.get(roomId);
    users?.delete(userId);
    if (users && users.size === 0) this.inCall.delete(roomId);
    this.broadcast(roomId);
  }

  private broadcast(roomId: string): void {
    socketGateway.toChannel(channels.room(roomId), PlatformEvents.call.state, this.state(roomId));
  }
}

export const callsService = new CallsService();

/** Room membership drives call access: leaving or being kicked ends your call. */
export function registerCallSubscribers(): void {
  platformEvents.on('room.memberRemoved', async ({ roomId, userId, reason, roomClosed }) => {
    await callsService.removeFromCall(roomId, userId, reason === 'KICKED' ? 'KICKED' : 'LEFT_ROOM');
    if (roomClosed) await callsService.closeCall(roomId);
  });
}
