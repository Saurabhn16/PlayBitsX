import { logger } from '../logging/logger';

/** Runs `task` every `everyMs` without overlapping runs. Returns a stop function. */
export function startIntervalJob(name: string, everyMs: number, task: () => Promise<unknown>): () => void {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await task();
    } catch (err) {
      logger.error({ err, job: name }, 'interval job failed');
    } finally {
      running = false;
    }
  }, everyMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
