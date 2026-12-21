import { logger } from '../logging/logger';

type Cleanup = () => Promise<unknown> | unknown;

/** Runs cleanups in order on SIGINT/SIGTERM, then exits. */
export function registerGracefulShutdown(cleanups: Cleanup[], timeoutMs = 10_000): void {
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');
    const force = setTimeout(() => process.exit(1), timeoutMs);
    force.unref();
    for (const cleanup of cleanups) {
      try {
        await cleanup();
      } catch (err) {
        logger.error({ err }, 'cleanup failed');
      }
    }
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}
