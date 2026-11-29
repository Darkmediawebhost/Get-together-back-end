import type { FieldError } from '../types/domain';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: FieldError[] | Record<string, unknown>[] ;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: FieldError[] | Record<string, unknown>[],
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
