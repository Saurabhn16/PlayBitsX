import Redis from 'ioredis';
import { logger } from '../logging/logger';

/**
 * Optional Redis connection pair for the Socket.IO adapter. Returns null when
 * REDIS_URL is not configured (single-instance deployment).
 */
export function createRedisPubSub(url: string | undefined): { pub: Redis; sub: Redis } | null {
  if (!url) return null;
  const pub = new Redis(url, { maxRetriesPerRequest: null, lazyConnect: false });
  const sub = pub.duplicate();
  for (const [name, client] of [
    ['pub', pub],
    ['sub', sub],
  ] as const) {
    client.on('error', (err) => logger.error({ err, client: name }, 'redis error'));
  }
  return { pub, sub };
}
