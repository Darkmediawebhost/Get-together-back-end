import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { COOKIE_NAME } from '../config/constants';
import { env } from '../config/env';
import type { AuthTokenPayload, Role } from '../types/domain';
import { AppError } from '../utils/AppError';

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token || typeof token !== 'string') {
    next(new AppError(401, 'UNAUTHORIZED', 'Sign in required.'));
    return;
  }
  try {
    const decoded = jwt.verify(token, env().JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof decoded === 'string' || !decoded.sub || !decoded.role || !decoded.email) {
      next(new AppError(401, 'UNAUTHORIZED', 'Sign in required.'));
      return;
    }
    const role = decoded.role;
    if (role !== 'superadmin' && role !== 'admin' && role !== 'scanner') {
      next(new AppError(401, 'UNAUTHORIZED', 'Sign in required.'));
      return;
    }
    const admin: AuthTokenPayload = {
      sub: decoded.sub,
      role,
      email: String(decoded.email),
    };
    req.admin = admin;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      next(new AppError(401, 'UNAUTHORIZED', 'Session expired. Please sign in again.'));
      return;
    }
    next(new AppError(401, 'UNAUTHORIZED', 'Sign in required.'));
  }
}

export function requireRoles(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.admin || !roles.includes(req.admin.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have access to this action.'));
      return;
    }
    next();
  };
}

export function getAdmin(req: Request): AuthTokenPayload {
  if (!req.admin) throw new AppError(401, 'UNAUTHORIZED', 'Sign in required.');
  return req.admin;
}
