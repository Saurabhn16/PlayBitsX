import { PlatformEvents, type ChatMessageDto } from '@bitlobby/contracts';
import type { ChatMessage, User } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { channels } from '../../shared/constants/channels';
import { roomsService } from '../rooms/rooms.service';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';

function toDto(m: ChatMessage & { user: Pick<User, 'id' | 'username' | 'displayName' | 'avatarColor'> }): ChatMessageDto {
  return { id: m.id, roomId: m.roomId, user: toUserSummary(m.user), body: m.body, createdAt: m.createdAt.toISOString() };
}

/** Room chat: available in the lobby and during any game played in the room. */
export const chatService = {
  async send(userId: string, roomId: string, body: string): Promise<ChatMessageDto> {
    await roomsService.assertMember(roomId, userId);
    const message = await prisma.chatMessage.create({
      data: { roomId, userId, body },
      include: { user: { select: userSummarySelect } },
    });
    const dto = toDto(message);
    socketGateway.toChannel(channels.room(roomId), PlatformEvents.chat.message, dto);
    return dto;
  },

  async recent(userId: string, roomId: string, limit = 50): Promise<ChatMessageDto[]> {
    await roomsService.assertMember(roomId, userId);
    const messages = await prisma.chatMessage.findMany({
      where: { roomId },
      include: { user: { select: userSummarySelect } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return messages.reverse().map(toDto);
  },
};
