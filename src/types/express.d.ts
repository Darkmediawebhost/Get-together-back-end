import type { AuthTokenPayload } from './domain';

declare global {
  namespace Express {
    interface Request {
      admin?: AuthTokenPayload;
    }
  }
}

export {};
