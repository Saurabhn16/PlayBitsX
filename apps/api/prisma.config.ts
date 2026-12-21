import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'prisma/config';

// apps/api/.env wins over the repository-root .env; real env vars win over both.
loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });
loadEnv({ path: path.resolve(process.cwd(), '../../.env'), quiet: true });

export default defineConfig({
  // Multi-file schema: platform.prisma + games/<gameId>.prisma
  schema: path.join('prisma', 'schema'),
  migrations: {
    path: path.join('prisma', 'migrations'),
    seed: 'tsx prisma/seed.ts',
  },
});
