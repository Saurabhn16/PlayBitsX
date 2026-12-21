import { ErrorCodes, PlatformEvents, type ChatMessageDto } from '@bitlobby/contracts';
import type { ChatMessage, User } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { channels } from '../../shared/constants/channels';
import { Errors } from '../../shared/errors/app-error';
import { gameRegistry } from '../game-registry/game-registry';
import { roomsService } from '../rooms/rooms.service';
import { toUserSummary, userSummarySelect } from '../users/user.mapper';

function toDto(m: ChatMessage & { user: Pick<User, 'id' | 'username' | 'displayName' | 'avatarColor'> }): ChatMessageDto {
  return { id: m.id, roomId: m.roomId, user: toUserSummary(m.user), body: m.body, createdAt: m.createdAt.toISOString() };
}

/** Room chat: available in the lobby, and during games that do not turn it off. */
export const chatService = {
  async send(userId: string, roomId: string, body: string): Promise<ChatMessageDto> {
    await roomsService.assertMember(roomId, userId);
    // Some games replace chat while they run (Draw & Guess: the word must not leak).
    const room = await prisma.gameRoom.findUnique({ where: { id: roomId }, select: { status: true, gameId: true } });
    if (room?.status === 'IN_GAME' && gameRegistry.has(room.gameId) && !gameRegistry.get(room.gameId).supportedFeatures.chat) {
      throw Errors.forbidden('Chat is off during this game', ErrorCodes.CHAT_DISABLED);
    }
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
