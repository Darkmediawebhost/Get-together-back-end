import { AppError } from './AppError';

interface MongoDuplicate {
  code: number;
  keyPattern?: Record<string, unknown>;
  keyValue?: Record<string, unknown>;
}

function isDuplicate(err: unknown): err is MongoDuplicate {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

export function duplicateError(err: unknown): AppError | null {
  if (err instanceof AppError) return err;
  if (!isDuplicate(err)) return null;
  const key = Object.keys(err.keyPattern ?? err.keyValue ?? {})[0] ?? 'value';
  if (key === 'mobileNumber') {
    return new AppError(409, 'DUPLICATE_MOBILE', 'This mobile number is already registered.', [
      { field: 'mobileNumber', message: 'This mobile number is already registered.' },
    ]);
  }
  if (key === 'email') {
    return new AppError(409, 'DUPLICATE_EMAIL', 'This email is already registered.', [
      { field: 'email', message: 'This email is already registered.' },
    ]);
  }
  return new AppError(409, 'DUPLICATE', 'This value is already in use.', [
    { field: key, message: 'This value is already in use.' },
  ]);
}
