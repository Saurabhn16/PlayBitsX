import { Prisma, PrismaClient } from '@prisma/client';
import { env } from '../../config/env';
import { logger } from '../logging/logger';

export const prisma = new PrismaClient({
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

/** The client handed to code running inside `prisma.$transaction`. */
export type DbTransaction = Prisma.TransactionClient;

export { Prisma };

const RETRYABLE_CODES = new Set(['P2034']); // write conflict / deadlock

/**
 * Interactive transaction with bounded retries on write conflicts and deadlocks.
 */
export async function withTransaction<T>(
  fn: (tx: DbTransaction) => Promise<T>,
  options: { attempts?: number; timeoutMs?: number } = {},
): Promise<T> {
  const attempts = options.attempts ?? 3;
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(fn, { maxWait: 10_000, timeout: options.timeoutMs ?? 15_000 });
    } catch (err) {
      const retryable = err instanceof Prisma.PrismaClientKnownRequestError && RETRYABLE_CODES.has(err.code);
      if (!retryable || attempt >= attempts) throw err;
      await new Promise((resolve) => setTimeout(resolve, 25 * attempt));
    }
  }
}

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export class DatabaseUnavailableError extends Error {
  constructor(public readonly target: string) {
    super(
      `Cannot reach PostgreSQL at ${target}. Is Docker Desktop running? ` +
        'Start the database with: docker compose up -d postgres (or run scripts/dev.ps1).',
    );
    this.name = 'DatabaseUnavailableError';
  }
}

/** host:port of DATABASE_URL, without credentials, for log messages. */
function databaseTarget(): string {
  try {
    const url = new URL(env.DATABASE_URL);
    return `${url.hostname}:${url.port || 5432}`;
  } catch {
    return 'DATABASE_URL';
  }
}

/**
 * Waits for the database at startup (it may still be booting, e.g. right after
 * Docker starts) and fails with an actionable message instead of a stack trace.
 */
export async function waitForDatabase(options: { attempts?: number; delayMs?: number } = {}): Promise<void> {
  // Each failed attempt takes ~4s (connect timeout) + delay: about 45s in total.
  const attempts = options.attempts ?? 8;
  const delayMs = options.delayMs ?? 2_000;
  const target = databaseTarget();
  for (let attempt = 1; ; attempt++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      if (attempt > 1) logger.info(`database reachable at ${target}`);
      return;
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientInitializationError)) throw err;
      if (attempt >= attempts) throw new DatabaseUnavailableError(target);
      logger.warn(`waiting for database at ${target} (${attempt}/${attempts}) - is Docker running?`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
