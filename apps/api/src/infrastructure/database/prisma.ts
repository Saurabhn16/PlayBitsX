import { Prisma, PrismaClient } from '@prisma/client';
import { env } from '../../config/env';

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
