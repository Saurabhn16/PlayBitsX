import {
  ErrorCodes,
  GameActionEnvelopeSchema,
  PlatformEvents,
  RelayEnvelopeSchema,
  SessionRefSchema,
  type RelayMessageDto,
} from '@bitlobby/contracts';
import type { AnyGameDefinition, GameActionBase } from '@bitlobby/game-sdk';
import { ZodError } from 'zod';
import { onCommand } from '../../infrastructure/socket/socket.command';
import { TokenBucket } from '../../infrastructure/socket/socket-rate-limiter';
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

/** Relay messages are frequent: about 40 a second, at most 2 KB each. */
const RELAY_MAX_BYTES = 2_048;
const relayBuckets = new WeakMap<AppSocket, TokenBucket>();
function relayBucket(socket: AppSocket): TokenBucket {
  let bucket = relayBuckets.get(socket);
  if (!bucket) relayBuckets.set(socket, (bucket = new TokenBucket(80, 40)));
  return bucket;
}

/**
 * Binds a game's relay events: checked and broadcast to the session without
 * the action pipeline. Fire-and-forget; a refused message is dropped.
 */
function registerRelayEvents(socket: AppSocket, definition: AnyGameDefinition): void {
  for (const [event, binding] of Object.entries(definition.relay?.events ?? {})) {
    socket.on(event, async (raw: unknown) => {
      try {
        if (!relayBucket(socket).tryConsume() || JSON.stringify(raw ?? null).length > RELAY_MAX_BYTES) return;
        const { sessionId, data } = RelayEnvelopeSchema.parse(raw);
        const parsed = binding.parse(data);
        const from = socket.data.user.id;
        if (!(await gameSessionService.relay(sessionId, definition.id, event, from, parsed))) return;
        const message: RelayMessageDto = { sessionId, event, from, data: parsed };
        socket.to(channels.session(sessionId)).emit(event, message);
      } catch {
        // Malformed or unauthorised: dropped.
      }
    });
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

    onCommand(socket, PlatformEvents.session.relaySync, async (raw) => {
      const { sessionId } = validate(SessionRefSchema, raw);
      return gameSessionService.relaySnapshot(sessionId, socket.data.user.id);
    });

    for (const definition of gameRegistry.list()) {
      registerGameEvents(socket, definition);
      registerRelayEvents(socket, definition);
    }
  },
};
