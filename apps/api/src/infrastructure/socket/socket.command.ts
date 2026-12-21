import type { Ack } from '@bitlobby/contracts';
import { Errors, INTERNAL_ERROR_BODY, toKnownErrorBody } from '../../shared/errors/app-error';
import { logger } from '../logging/logger';
import { TokenBucket } from './socket-rate-limiter';
import type { AppSocket } from './socket.types';

const buckets = new WeakMap<AppSocket, TokenBucket>();

function bucketFor(socket: AppSocket): TokenBucket {
  let bucket = buckets.get(socket);
  if (!bucket) {
    bucket = new TokenBucket(20, 10);
    buckets.set(socket, bucket);
  }
  return bucket;
}

/**
 * Registers a client → server command with rate limiting, error mapping and a
 * uniform `Ack<T>` reply. Handlers throw AppError for expected failures.
 */
export function onCommand<T>(
  socket: AppSocket,
  event: string,
  handler: (payload: unknown) => Promise<T> | T,
  onError?: (err: unknown, payload: unknown) => void,
): void {
  socket.on(event, async (payload: unknown, ack?: unknown) => {
    const reply = (typeof ack === 'function' ? ack : () => undefined) as (res: Ack<T | null>) => void;
    try {
      if (!bucketFor(socket).tryConsume()) throw Errors.rateLimited();
      const data = await handler(payload);
      reply({ ok: true, data: data ?? null });
    } catch (err) {
      onError?.(err, payload);
      const known = toKnownErrorBody(err);
      if (!known) logger.error({ err, event, userId: socket.data.user?.id }, 'socket command failed');
      reply({ ok: false, error: known ? known.body : INTERNAL_ERROR_BODY });
    }
  });
}
