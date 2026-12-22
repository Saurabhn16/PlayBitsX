import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

// apps/api/.env first, then the repository-root .env. Existing env vars always win.
loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });
loadEnv({ path: path.resolve(process.cwd(), '../../.env'), quiet: true });

const booleanString = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

/** Reverse proxies in front of the API: 'true'/'1' = one (nginx, Railway), '2' = two (Vercel rewrite → Railway). */
const proxyHops = z
  .string()
  .regex(/^(true|false|\d*)$/, 'TRUST_PROXY must be true, false or a number of proxy hops')
  .optional()
  .transform((v) => (!v || v === 'false' ? 0 : v === 'true' ? 1 : Number(v)));

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(30),
  COOKIE_SECURE: booleanString,
  TRUST_PROXY: proxyHops,
  // Audio/video calls (LiveKit). Calls are disabled unless URL, key and secret are all set.
  /** LiveKit URL browsers connect to, e.g. ws://localhost:7880 or wss://<project>.livekit.cloud */
  LIVEKIT_URL: optionalString,
  /** Server-to-server LiveKit API URL; defaults to LIVEKIT_URL with http(s). */
  LIVEKIT_API_URL: optionalString,
  LIVEKIT_API_KEY: optionalString,
  LIVEKIT_API_SECRET: optionalString,
  /** Lifetime of call join tokens; LiveKit refreshes tokens of connected clients itself. */
  LIVEKIT_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(120),
  CORS_ORIGIN: z
    .string()
    .default('http://localhost:5173')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
});

export type Env = z.infer<typeof EnvSchema>;

function loadConfig(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export const env = loadConfig();
