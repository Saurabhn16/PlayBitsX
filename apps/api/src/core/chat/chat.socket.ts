import { ChatSendSchema, PlatformEvents } from '@bitlobby/contracts';
import { onCommand } from '../../infrastructure/socket/socket.command';
import type { SocketModule } from '../../infrastructure/socket/socket.types';
import { validate } from '../../shared/validation/validate';
import { chatService } from './chat.service';

export const chatSocketModule: SocketModule = {
  name: 'chat',
  register(socket) {
    onCommand(socket, PlatformEvents.chat.send, async (raw) => {
      const { roomId, body } = validate(ChatSendSchema, raw);
      return chatService.send(socket.data.user.id, roomId, body);
    });
  },
};
