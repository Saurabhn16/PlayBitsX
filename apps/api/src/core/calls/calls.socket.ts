import { CallLeaveSchema, CallRefSchema, PlatformEvents } from '@bitlobby/contracts';
import { onCommand } from '../../infrastructure/socket/socket.command';
import type { SocketModule } from '../../infrastructure/socket/socket.types';
import { channels } from '../../shared/constants/channels';
import { validate } from '../../shared/validation/validate';
import { callsService } from './calls.service';

/** Announces being in a call. Calls are named by id, or by the game room they were opened in. */
export const callsSocketModule: SocketModule = {
  name: 'calls',
  register(socket) {
    const userId = socket.data.user.id;
    onCommand(socket, PlatformEvents.call.status, (raw) => callsService.status(userId, validate(CallRefSchema, raw)));
    onCommand(socket, PlatformEvents.call.join, async (raw) => {
      const state = await callsService.join(userId, socket.id, validate(CallRefSchema, raw));
      if (!state.callId) return state;
      await socket.join(channels.call(state.callId));
      // Read again: a change between joining the call and its channel would be missed.
      return callsService.status(userId, { callId: state.callId });
    });
    onCommand(socket, PlatformEvents.call.leave, async (raw) => {
      const { replaced } = validate(CallLeaveSchema, raw);
      const state = await callsService.leave(userId, socket.id, validate(CallRefSchema, raw), replaced);
      if (state.callId) await socket.leave(channels.call(state.callId));
      return { callId: state.callId, roomId: state.roomId, participantIds: state.participantIds };
    });
  },
  onDisconnect(socket) {
    return callsService.disconnect(socket.data.user.id, socket.id);
  },
};
