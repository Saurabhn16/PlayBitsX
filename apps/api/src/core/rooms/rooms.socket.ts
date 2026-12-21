import { PlatformEvents, RoomRefSchema } from '@bitlobby/contracts';
import { onCommand } from '../../infrastructure/socket/socket.command';
import type { SocketModule } from '../../infrastructure/socket/socket.types';
import { channels } from '../../shared/constants/channels';
import { validate } from '../../shared/validation/validate';
import { roomsService } from './rooms.service';

export const roomsSocketModule: SocketModule = {
  name: 'rooms',
  register(socket) {
    onCommand(socket, PlatformEvents.room.subscribe, async (raw) => {
      const { roomId } = validate(RoomRefSchema, raw);
      await roomsService.assertMember(roomId, socket.data.user.id);
      await socket.join(channels.room(roomId));
      return roomsService.getDto(roomId);
    });

    onCommand(socket, PlatformEvents.room.unsubscribe, async (raw) => {
      const { roomId } = validate(RoomRefSchema, raw);
      await socket.leave(channels.room(roomId));
      return null;
    });
  },
};
