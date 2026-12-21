import argon2 from 'argon2';
import { ErrorCodes, type AuthResponse, type LoginInput, type RegisterInput } from '@bitlobby/contracts';
import { env } from '../../config/env';
import { isUniqueViolation, prisma } from '../../infrastructure/database/prisma';
import { AppError, Errors } from '../../shared/errors/app-error';
import { toCurrentUser } from '../users/user.mapper';
import { hashRefreshToken, newRefreshToken, signAccessToken } from './token.service';

const AVATAR_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6', '#ef4444', '#84cc16'];

export interface AuthResult {
  response: AuthResponse;
  refreshToken: { raw: string; expiresAt: Date };
}

async function issueTokens(user: Parameters<typeof toCurrentUser>[0]): Promise<AuthResult> {
  const refresh = newRefreshToken();
  await prisma.refreshToken.create({ data: { userId: user.id, tokenHash: refresh.hash, expiresAt: refresh.expiresAt } });
  return {
    response: {
      user: toCurrentUser(user),
      accessToken: signAccessToken({ id: user.id, username: user.username }),
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    },
    refreshToken: { raw: refresh.raw, expiresAt: refresh.expiresAt },
  };
}

export const authService = {
  async register(input: RegisterInput): Promise<AuthResult> {
    const username = input.username.toLowerCase();
    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: input.email }, { username }] },
      select: { email: true },
    });
    if (existing) {
      throw existing.email === input.email
        ? Errors.conflict(ErrorCodes.EMAIL_TAKEN, 'That email is already registered')
        : Errors.conflict(ErrorCodes.USERNAME_TAKEN, 'That username is taken');
    }
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    try {
      const user = await prisma.user.create({
        data: {
          email: input.email,
          username,
          displayName: input.displayName ?? input.username,
          passwordHash,
          avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]!,
        },
      });
      return await issueTokens(user);
    } catch (err) {
      if (isUniqueViolation(err)) throw Errors.conflict(ErrorCodes.USERNAME_TAKEN, 'Email or username already taken');
      throw err;
    }
  },

  async login(input: LoginInput): Promise<AuthResult> {
    const identifier = input.identifier.toLowerCase();
    const user = await prisma.user.findFirst({ where: { OR: [{ email: identifier }, { username: identifier }] } });
    const valid = user ? await argon2.verify(user.passwordHash, input.password) : false;
    if (!user || !valid) throw Errors.unauthorized('Invalid email/username or password', ErrorCodes.INVALID_CREDENTIALS);
    return issueTokens(user);
  },

  /** Rotates the refresh token. Reuse of a revoked token revokes the whole family. */
  async refresh(rawToken: string | undefined): Promise<AuthResult> {
    if (!rawToken) throw Errors.unauthorized('No refresh token');
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(rawToken) },
      include: { user: true },
    });
    if (!stored) throw Errors.unauthorized('Invalid refresh token');
    if (stored.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw Errors.unauthorized('Refresh token reuse detected; please sign in again');
    }
    if (stored.expiresAt < new Date()) throw Errors.unauthorized('Refresh token expired');

    const revoked = await prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Refresh token already used');
    return issueTokens(stored.user);
  },

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashRefreshToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },
};
