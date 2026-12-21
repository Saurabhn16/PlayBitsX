import type { Server, Socket } from 'socket.io';
import type { AuthUser } from '../../shared/types/auth';

export interface SocketData {
  user: AuthUser;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AppSocket = Socket<any, any, any, SocketData>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AppServer = Server<any, any, any, SocketData>;

/** A feature module's socket surface. Registered once per connection. */
export interface SocketModule {
  readonly name: string;
  register(socket: AppSocket): void;
  /** Optional cleanup after the socket disconnects. */
  onDisconnect?(socket: AppSocket): void | Promise<void>;
}
