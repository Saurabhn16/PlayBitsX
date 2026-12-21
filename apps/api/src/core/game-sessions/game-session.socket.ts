import {
  ErrorCodes,
  GameActionEnvelopeSchema,
  PlatformEvents,
  SessionRefSchema,
} from '@bitlobby/contracts';
import type { AnyGameDefinition, GameActionBase } from '@bitlobby/game-sdk';
import { ZodError } from 'zod';
import { onCommand } from '../../infrastructure/socket/socket.command';
import type { AppSocket, SocketModule } from '../../infrastructure/socket/socket.types';
import { channels } from '../../shared/constants/channels';
import { AppError, Errors, zodIssues } from '../../shared/errors/app-error';
import { validate } from '../../shared/validation/validate';
import { gameRegistry } from '../game-registry/game-registry';
import { gameSessionService } from './game-session.service';

async function pushStateSync(socket: AppSocket, sessionId: string): Promise<{ gameId: string; version: number }> {
  const { definition, sync } = await gameSessionService.getStateSync(sessionId, socket.data.user.id);
  socket.emit(definition.events.stateEvent, sync);
  return { gameId: definition.id, version: sync.version };
}

/**
 * Binds every inbound event a game declares to the generic action pipeline.
 * The platform never interprets the payload; the game's binding parses it.
 */
function registerGameEvents(socket: AppSocket, definition: AnyGameDefinition): void {
  for (const [event, binding] of Object.entries(definition.events.inbound)) {
    onCommand(
      socket,
      event,
      async (raw) => {
        const envelope = validate(GameActionEnvelopeSchema, raw);
        let action: GameActionBase;
        try {
          action = binding.parse(envelope.payload ?? {});
        } catch (err) {
          throw Errors.validation(`Invalid payload for ${event}`, err instanceof ZodError ? zodIssues(err) : undefined);
        }
        const ack = await gameSessionService.dispatch({
          kind: 'action',
          sessionId: envelope.sessionId,
          requestId: envelope.requestId,
          expectedVersion: envelope.expectedVersion,
          expectedGameId: definition.id,
          actor: { kind: 'player', playerId: socket.data.user.id },
          action,
        });
        // A retried request changed nothing; make sure this client is in sync.
        if (ack.duplicate) await pushStateSync(socket, envelope.sessionId);
        return ack;
      },
      (err, raw) => {
        // A stale client gets the current state pushed so it can recover.
        const sessionId = (raw as { sessionId?: unknown } | null)?.sessionId;
        if (err instanceof AppError && err.code === ErrorCodes.STALE_STATE && typeof sessionId === 'string') {
          void pushStateSync(socket, sessionId).catch(() => undefined);
        }
      },
    );
  }
}

export const gameSessionSocketModule: SocketModule = {
  name: 'game-sessions',
  register(socket) {
    onCommand(socket, PlatformEvents.session.subscribe, async (raw) => {
      const { sessionId } = validate(SessionRefSchema, raw);
      await gameSessionService.assertParticipant(sessionId, socket.data.user.id);
      await socket.join(channels.session(sessionId));
      return pushStateSync(socket, sessionId);
    });

    onCommand(socket, PlatformEvents.session.unsubscribe, async (raw) => {
      const { sessionId } = validate(SessionRefSchema, raw);
      await socket.leave(channels.session(sessionId));
      return null;
    });

    onCommand(socket, PlatformEvents.session.sync, async (raw) => {
      const { sessionId } = validate(SessionRefSchema, raw);
      return pushStateSync(socket, sessionId);
    });

    for (const definition of gameRegistry.list()) registerGameEvents(socket, definition);
  },
};
