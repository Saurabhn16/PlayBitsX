import type { SocketModule } from '../../infrastructure/socket/socket.types';
import { presenceService } from './presence.service';

export const presenceSocketModule: SocketModule = {
  name: 'presence',
  register(socket) {
    void presenceService.connect(socket.data.user.id, socket.id);
  },
  onDisconnect(socket) {
    presenceService.disconnect(socket.data.user.id, socket.id);
  },
};
