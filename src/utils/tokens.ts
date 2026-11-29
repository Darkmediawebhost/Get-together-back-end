import crypto from 'node:crypto';
import { env } from '../config/env';

/**
 * QR payload is an opaque random value plus an HMAC.
 * The code never contains a name, phone, or email. The server looks the token up.
 */
export function createQrToken(): string {
  const raw = crypto.randomBytes(32).toString('base64url');
  const sig = crypto.createHmac('sha256', env().QR_SECRET).update(raw).digest('base64url');
  return `${raw}.${sig}`;
}

export function isValidQrToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [raw, sig] = parts;
  if (!raw || !sig) return false;
  const expected = crypto.createHmac('sha256', env().QR_SECRET).update(raw).digest('base64url');
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function createAccessKey(): string {
  return crypto.randomBytes(32).toString('base64url');
}
