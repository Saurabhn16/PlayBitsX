import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { Errors } from '../../shared/errors/app-error';
import type { AuthUser } from '../../shared/types/auth';
import { randomToken } from '../../shared/utilities/random';

interface AccessTokenClaims {
  sub: string;
  username: string;
}

export function signAccessToken(user: AuthUser): string {
  return jwt.sign({ username: user.username } satisfies Omit<AccessTokenClaims, 'sub'>, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): AuthUser {
  try {
    const claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as AccessTokenClaims;
    if (!claims.sub || !claims.username) throw new Error('malformed token');
    return { id: claims.sub, username: claims.username };
  } catch {
    throw Errors.unauthorized('Invalid or expired access token');
  }
}

export function newRefreshToken(): { raw: string; hash: string; expiresAt: Date } {
  const raw = randomToken(48);
  return {
    raw,
    hash: hashRefreshToken(raw),
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
  };
}

export function hashRefreshToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}
