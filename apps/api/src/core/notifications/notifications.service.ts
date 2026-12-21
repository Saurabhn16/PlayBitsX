import { PlatformEvents, type NotificationDto, type NotificationListDto } from '@bitlobby/contracts';
import type { Notification, Prisma } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { Errors } from '../../shared/errors/app-error';

export interface NotifyInput {
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

function toDto(n: Notification): NotificationDto {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    data: (n.data ?? {}) as Record<string, unknown>,
    readAt: n.readAt?.toISOString() ?? null,
    createdAt: n.createdAt.toISOString(),
  };
}

export const notificationsService = {
  /** Persists a notification and pushes it to the user's open sockets. */
  async notify(userId: string, input: NotifyInput): Promise<NotificationDto> {
    const created = await prisma.notification.create({
      data: {
        userId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: (input.data ?? {}) as Prisma.InputJsonObject,
      },
    });
    const dto = toDto(created);
    socketGateway.toUser(userId, PlatformEvents.notification.new, dto);
    return dto;
  },

  async list(userId: string, options: { unreadOnly: boolean; limit: number }): Promise<NotificationListDto> {
    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId, ...(options.unreadOnly ? { readAt: null } : {}) },
        orderBy: { createdAt: 'desc' },
        take: options.limit,
      }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items: items.map(toDto), unreadCount };
  },

  async markRead(userId: string, id: string): Promise<void> {
    const result = await prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (result.count === 0) {
      const exists = await prisma.notification.count({ where: { id, userId } });
      if (!exists) throw Errors.notFound('Notification');
    }
  },

  async markAllRead(userId: string): Promise<void> {
    await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  },
};
