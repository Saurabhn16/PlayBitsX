import path from 'node:path';
import { config as loadEnv } from 'dotenv';

// Runs before any application module is imported in each test file.
loadEnv({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
loadEnv({ path: path.resolve(__dirname, '../../../../../.env'), quiet: true });

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_ACCESS_SECRET ??= 'integration-test-secret-that-is-long-enough-123';
process.env.CORS_ORIGIN = 'http://localhost:5173';
delete process.env.REDIS_URL;
