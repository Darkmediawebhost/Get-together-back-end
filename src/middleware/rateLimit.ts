import rateLimit from 'express-rate-limit';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { sendError } from '../utils/http';

function limited(_req: Request, res: Response): void {
  sendError(res, 429, 'RATE_LIMITED', 'Too many requests. Please wait and try again.');
}

function build(max: number, windowMs: number) {
  if (process.env.NODE_ENV === 'test') {
    return (_req: Request, _res: Response, next: NextFunction) => next();
  }
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: limited,
  });
}

export const globalRateLimit = build(300, 60 * 1000);

export function registerRateLimit() {
  const config = env();
  return build(config.REGISTER_RATE_LIMIT_MAX, config.REGISTER_RATE_LIMIT_WINDOW_MS);
}

export function loginRateLimit() {
  const config = env();
  return build(config.LOGIN_RATE_LIMIT_MAX, config.LOGIN_RATE_LIMIT_WINDOW_MS);
}

export const exportRateLimit = build(20, 15 * 60 * 1000);
export const badgeJobRateLimit = build(20, 15 * 60 * 1000);
export const lookupRateLimit = build(30, 60 * 1000);
