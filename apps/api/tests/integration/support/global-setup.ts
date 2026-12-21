import { execSync } from 'node:child_process';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';

/**
 * Brings the test database up to date with the migrations (creating it if
 * needed). Non-destructive: tests empty the tables themselves (resetDatabase).
 */
export default function setup(): void {
  loadEnv({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
  loadEnv({ path: path.resolve(__dirname, '../../../../../.env'), quiet: true });
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is not set (see .env.example)');
  if (!/test/i.test(url)) throw new Error(`Refusing to reset a database whose URL does not mention "test": ${url}`);
  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '../../..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
