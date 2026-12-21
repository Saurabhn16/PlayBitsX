import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { LoginSchema, RegisterSchema } from '@bitlobby/contracts';
import { env } from '../../config/env';
import { validate } from '../../shared/validation/validate';
import { authService, type AuthResult } from './auth.service';

const REFRESH_COOKIE = 'bl_refresh';
const COOKIE_PATH = '/api/auth';

function setRefreshCookie(res: Response, token: AuthResult['refreshToken']): void {
  res.cookie(REFRESH_COOKIE, token.raw, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: COOKIE_PATH,
    expires: token.expiresAt,
  });
}

/**
 * Login attempts count per client IP *and* account name. Behind the Vercel
 * rewrite many players share a few proxy IPs, so an IP-only key would let
 * them block each other; adding the name still caps guesses per account.
 */
export function loginRateKey(ip: string | undefined, body: unknown): string {
  const identifier = (body as { identifier?: unknown } | undefined)?.identifier;
  const account = typeof identifier === 'string' ? identifier.trim().toLowerCase().slice(0, 64) : '';
  return `${ip ?? 'unknown'}|${account}`;
}

export function authRoutes(): Router {
  const router = Router();
  const limits = { windowMs: 60_000, limit: env.NODE_ENV === 'test' ? 1000 : 20, standardHeaders: 'draft-7', legacyHeaders: false } as const;
  const limiter = rateLimit(limits);
  const loginLimiter = rateLimit({ ...limits, keyGenerator: (req) => loginRateKey(req.ip, req.body) });

  router.post('/register', limiter, async (req, res) => {
    const result = await authService.register(validate(RegisterSchema, req.body));
    setRefreshCookie(res, result.refreshToken);
    res.status(201).json(result.response);
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const result = await authService.login(validate(LoginSchema, req.body));
    setRefreshCookie(res, result.refreshToken);
    res.json(result.response);
  });

  router.post('/refresh', async (req, res) => {
    try {
      const result = await authService.refresh(req.cookies?.[REFRESH_COOKIE]);
      setRefreshCookie(res, result.refreshToken);
      res.json(result.response);
    } catch (err) {
      res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
      throw err;
    }
  });

  router.post('/logout', async (req, res) => {
    await authService.logout(req.cookies?.[REFRESH_COOKIE]);
    res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    res.status(204).end();
  });

  return router;
}
