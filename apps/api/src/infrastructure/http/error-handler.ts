import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ErrorCodes } from '@bitlobby/contracts';
import { INTERNAL_ERROR_BODY, toKnownErrorBody } from '../../shared/errors/app-error';
import { isUniqueViolation } from '../database/prisma';
import { logger } from '../logging/logger';

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const known = toKnownErrorBody(err);
  if (known) {
    res.status(known.status).json({ error: known.body });
    return;
  }
  if (isUniqueViolation(err)) {
    res.status(409).json({ error: { code: ErrorCodes.CONFLICT, message: 'Resource already exists' } });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: ErrorCodes.VALIDATION_FAILED, message: 'Malformed JSON body' } });
    return;
  }
  logger.error({ err, method: req.method, url: req.originalUrl }, 'unhandled request error');
  res.status(500).json({ error: INTERNAL_ERROR_BODY });
};

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ error: { code: ErrorCodes.NOT_FOUND, message: `No route for ${req.method} ${req.path}` } });
};
