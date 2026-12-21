import type { Request, RequestHandler } from 'express';
import { Errors } from '../../shared/errors/app-error';
import type { AuthUser } from '../../shared/types/auth';
import { verifyAccessToken } from './token.service';

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(Errors.unauthorized());
  req.user = verifyAccessToken(header.slice('Bearer '.length).trim());
  next();
};

/** The authenticated user; only valid behind requireAuth. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw Errors.unauthorized();
  return req.user;
}
