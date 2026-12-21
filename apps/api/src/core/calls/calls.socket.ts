import { PlatformEvents, RoomRefSchema } from '@bitlobby/contracts';
import { onCommand } from '../../infrastructure/socket/socket.command';
import type { SocketModule } from '../../infrastructure/socket/socket.types';
import { validate } from '../../shared/validation/validate';
import { callsService } from './calls.service';

/** Call presence for the room channel: who is connected to the room's call. */
export const callsSocketModule: SocketModule = {
  name: 'calls',
  register(socket) {
    const userId = socket.data.user.id;
    onCommand(socket, PlatformEvents.call.status, async (raw) => {
      const { roomId } = validate(RoomRefSchema, raw);
      return callsService.status(userId, roomId);
    });
    onCommand(socket, PlatformEvents.call.join, async (raw) => {
      const { roomId } = validate(RoomRefSchema, raw);
      return callsService.join(userId, socket.id, roomId);
    });
    onCommand(socket, PlatformEvents.call.leave, async (raw) => {
      const { roomId } = validate(RoomRefSchema, raw);
      return callsService.leave(userId, socket.id, roomId);
    });
  },
  onDisconnect(socket) {
    callsService.disconnect(socket.data.user.id, socket.id);
  },
};
