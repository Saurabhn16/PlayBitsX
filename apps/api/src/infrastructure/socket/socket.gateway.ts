import { channels } from '../../shared/constants/channels';
import type { AppServer } from './socket.types';

/**
 * Outbound side of Socket.IO for application code. A no-op until the server
 * is attached, so services can run without sockets (scripts, some tests).
 * All operations go through the adapter, so they work across instances.
 */
class SocketGateway {
  private io: AppServer | null = null;

  attach(io: AppServer): void {
    this.io = io;
  }

  detach(): void {
    this.io = null;
  }

  toUser(userId: string, event: string, payload: unknown): void {
    this.io?.to(channels.user(userId)).emit(event, payload);
  }

  toUsers(userIds: readonly string[], event: string, payload: unknown): void {
    if (!this.io || userIds.length === 0) return;
    this.io.to(userIds.map((id) => channels.user(id))).emit(event, payload);
  }

  toChannel(channel: string, event: string, payload: unknown): void {
    this.io?.to(channel).emit(event, payload);
  }

  /** Subscribes every socket of a user to a channel. */
  joinUser(userId: string, channel: string): void {
    this.io?.in(channels.user(userId)).socketsJoin(channel);
  }

  leaveUser(userId: string, channel: string): void {
    this.io?.in(channels.user(userId)).socketsLeave(channel);
  }
}

export const socketGateway = new SocketGateway();
