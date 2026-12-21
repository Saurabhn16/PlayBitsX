import type { GameEventEnvelope, GameStateSync } from '@bitlobby/contracts';
import { isOwnedEvent, type AnyGameDefinition } from '@bitlobby/game-sdk';
import { logger } from '../../infrastructure/logging/logger';
import { socketGateway } from '../../infrastructure/socket/socket.gateway';
import { channels } from '../../shared/constants/channels';

export function buildStateSync(
  definition: AnyGameDefinition,
  sessionId: string,
  version: number,
  state: unknown,
  viewerId: string,
): GameStateSync<unknown, unknown> {
  return {
    sessionId,
    gameId: definition.id,
    version,
    public: definition.engine.getPublicState(state),
    private: definition.engine.getPrivateState(state, viewerId),
  };
}

/** Sends `{ public, private }` on the game's state event to each participant. */
export function publishStateSync(
  definition: AnyGameDefinition,
  sessionId: string,
  version: number,
  state: unknown,
  participantIds: readonly string[],
): void {
  for (const userId of participantIds) {
    socketGateway.toUser(
      userId,
      definition.events.stateEvent,
      buildStateSync(definition, sessionId, version, state, userId),
    );
  }
}

/** Maps engine domain events to the game's own socket events and emits them. */
export function publishGameEvents(
  definition: AnyGameDefinition,
  sessionId: string,
  version: number,
  state: unknown,
  events: readonly unknown[],
): void {
  for (const event of events) {
    for (const emission of definition.events.outbound(event, state)) {
      if (!isOwnedEvent(definition.id, emission.event)) {
        logger.error({ gameId: definition.id, event: emission.event }, 'game tried to emit outside its namespace');
        continue;
      }
      const envelope: GameEventEnvelope<unknown> = { sessionId, gameId: definition.id, version, data: emission.payload };
      if (emission.to === 'session') socketGateway.toChannel(channels.session(sessionId), emission.event, envelope);
      else socketGateway.toUser(emission.to.playerId, emission.event, envelope);
    }
  }
}
