import { PlatformEvents, type ClockSyncDto } from '@bitlobby/contracts';
import { onCommand } from './socket.command';
import type { SocketModule } from './socket.types';

/** Answers with server time so clients can show deadlines without clock skew. */
export const clockSocketModule: SocketModule = {
  name: 'clock',
  register(socket) {
    onCommand<ClockSyncDto>(socket, PlatformEvents.clock.sync, () => ({ now: Date.now() }));
  },
};
