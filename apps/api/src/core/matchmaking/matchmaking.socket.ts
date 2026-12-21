import { MatchmakingJoinSchema, PlatformEvents } from '@bitlobby/contracts';
import { onCommand } from '../../infrastructure/socket/socket.command';
import type { SocketModule } from '../../infrastructure/socket/socket.types';
import { validate } from '../../shared/validation/validate';
import { matchmakingService } from './matchmaking.service';

export const matchmakingSocketModule: SocketModule = {
  name: 'matchmaking',
  register(socket) {
    onCommand(socket, PlatformEvents.matchmaking.join, async (raw) =>
      matchmakingService.join(socket.data.user.id, socket.id, validate(MatchmakingJoinSchema, raw)),
    );
    onCommand(socket, PlatformEvents.matchmaking.leave, async () => {
      await matchmakingService.leave(socket.data.user.id);
      return null;
    });
    onCommand(socket, PlatformEvents.matchmaking.status, async () => matchmakingService.status(socket.data.user.id));
  },
  onDisconnect(socket) {
    return matchmakingService.removeSocket(socket.id);
  },
};
