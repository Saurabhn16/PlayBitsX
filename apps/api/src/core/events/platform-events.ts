import { EventEmitter } from 'node:events';
import type { PlayerStanding } from '@bitlobby/game-sdk';
import { logger } from '../../infrastructure/logging/logger';

/**
 * In-process domain events between core modules. Lets e.g. rooms and
 * notifications react to session lifecycle without circular imports.
 */
export interface PlatformEventMap {
  'session.started': { sessionId: string; roomId: string; gameId: string; playerIds: string[] };
  'session.playerLeft': { sessionId: string; roomId: string; gameId: string; userId: string };
  'session.ended': {
    sessionId: string;
    roomId: string;
    gameId: string;
    endReason: string;
    standings: readonly PlayerStanding[];
  };
  'room.changed': { roomId: string };
  /** A member left or was kicked; `roomClosed` when it was the last member. */
  'room.memberRemoved': { roomId: string; userId: string; reason: 'LEFT' | 'KICKED'; roomClosed: boolean };
  /** `blockerId` blocked `blockedId`; whatever was pending between them is void. */
  'user.blocked': { blockerId: string; blockedId: string };
  'presence.changed': { userId: string; status: 'online' | 'in_game' | 'offline' };
}

type Listener<K extends keyof PlatformEventMap> = (payload: PlatformEventMap[K]) => void | Promise<void>;

class PlatformEventBus {
  private readonly emitter = new EventEmitter().setMaxListeners(50);

  on<K extends keyof PlatformEventMap>(event: K, listener: Listener<K>): () => void {
    const wrapped = (payload: PlatformEventMap[K]) => {
      void Promise.resolve()
        .then(() => listener(payload))
        .catch((err) => logger.error({ err, event }, 'platform event listener failed'));
    };
    this.emitter.on(event, wrapped);
    return () => this.emitter.off(event, wrapped);
  }

  emit<K extends keyof PlatformEventMap>(event: K, payload: PlatformEventMap[K]): void {
    this.emitter.emit(event, payload);
  }

  removeAll(): void {
    this.emitter.removeAllListeners();
  }
}

export const platformEvents = new PlatformEventBus();
