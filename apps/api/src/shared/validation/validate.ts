import type { ZodType, ZodTypeDef } from 'zod';
import { Errors, zodIssues } from '../errors/app-error';

/** Parses input with a zod schema; throws a 400 AppError on failure. */
export function validate<T>(schema: ZodType<T, ZodTypeDef, unknown>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw Errors.validation('Invalid request', zodIssues(result.error));
  return result.data;
}
