import { ErrorCodes, type ApiErrorBody } from '@bitlobby/contracts';
import { ZodError } from 'zod';

/** An expected, client-facing error with an HTTP status and a stable code. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }

  toBody(): ApiErrorBody {
    return { code: this.code, message: this.message, ...(this.details !== undefined ? { details: this.details } : {}) };
  }
}

export const Errors = {
  validation: (message = 'Invalid request', details?: unknown) =>
    new AppError(400, ErrorCodes.VALIDATION_FAILED, message, details),
  unauthorized: (message = 'Authentication required', code: string = ErrorCodes.UNAUTHORIZED) =>
    new AppError(401, code, message),
  forbidden: (message = 'Not allowed', code: string = ErrorCodes.FORBIDDEN) => new AppError(403, code, message),
  notFound: (what: string) => new AppError(404, ErrorCodes.NOT_FOUND, `${what} not found`),
  conflict: (code: string, message: string, details?: unknown) => new AppError(409, code, message, details),
  unprocessable: (code: string, message: string) => new AppError(422, code, message),
  rateLimited: () => new AppError(429, ErrorCodes.RATE_LIMITED, 'Too many requests, slow down'),
};

export function zodIssues(err: ZodError) {
  return err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}

/** Converts known errors to a client body; returns null for unexpected errors. */
export function toKnownErrorBody(err: unknown): { status: number; body: ApiErrorBody } | null {
  if (err instanceof AppError) return { status: err.status, body: err.toBody() };
  if (err instanceof ZodError) {
    return {
      status: 400,
      body: { code: ErrorCodes.VALIDATION_FAILED, message: 'Invalid request', details: zodIssues(err) },
    };
  }
  return null;
}

export const INTERNAL_ERROR_BODY: ApiErrorBody = { code: ErrorCodes.INTERNAL, message: 'Something went wrong' };
