import { prisma } from './infrastructure/database/prisma';
import { registerGracefulShutdown } from './infrastructure/lifecycle/graceful-shutdown';
import { logger } from './infrastructure/logging/logger';
import { startServer } from './server';

async function main(): Promise<void> {
  const server = await startServer();
  registerGracefulShutdown([() => server.close(), () => prisma.$disconnect()]);
}

main().catch((err) => {
  logger.fatal({ err }, 'failed to start');
  process.exit(1);
});
