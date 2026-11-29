import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { AppError } from '../utils/AppError';
import { sendError } from '../utils/http';

interface MongoDuplicate {
  code: number;
  keyPattern?: Record<string, unknown>;
  keyValue?: Record<string, unknown>;
}

function isMongoDuplicate(err: unknown): err is MongoDuplicate {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

function duplicateMessage(err: MongoDuplicate): { code: string; message: string; field: string } {
  const key = Object.keys(err.keyPattern ?? err.keyValue ?? {})[0] ?? 'value';
  if (key === 'mobileNumber') {
    return { code: 'DUPLICATE_MOBILE', message: 'This mobile number is already registered.', field: 'mobileNumber' };
  }
  if (key === 'email') {
    return { code: 'DUPLICATE_EMAIL', message: 'This email is already registered.', field: 'email' };
  }
  if (key === 'registrationId') {
    return { code: 'DUPLICATE', message: 'Registration id collision. Please try again.', field: 'registrationId' };
  }
  return { code: 'DUPLICATE', message: 'This value is already in use.', field: key };
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) {
    res.end();
    return;
  }

  if (err instanceof Error && err.message === 'Origin not allowed') {
    sendError(res, 403, 'FORBIDDEN', 'Origin not allowed.');
    return;
  }

  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  if (err instanceof ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Please correct the highlighted fields.',
      err.issues.map((issue) => ({ field: issue.path.join('.') || 'body', message: issue.message })),
    );
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      sendError(res, 400, 'FILE_TOO_LARGE', 'Photo must be 5 MB or smaller.', [
        { field: 'photo', message: 'Photo must be 5 MB or smaller.' },
      ]);
      return;
    }
    sendError(res, 400, 'INVALID_FILE', 'The photo could not be uploaded.');
    return;
  }

  if (isMongoDuplicate(err)) {
    const mapped = duplicateMessage(err);
    sendError(res, 409, mapped.code, mapped.message, [{ field: mapped.field, message: mapped.message }]);
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(res, 400, 'INVALID_JSON', 'Request body must be valid JSON.');
    return;
  }

  const mongooseName = typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : '';
  if (mongooseName === 'CastError') {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid id.');
    return;
  }

  logger.error({ err, path: req.path, method: req.method }, 'unhandled error');
  const message = env().NODE_ENV === 'production' ? 'Something went wrong. Please try again.' : 'Internal server error';
  sendError(res, 500, 'INTERNAL_ERROR', message);
}
