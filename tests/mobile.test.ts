import { describe, expect, it } from 'vitest';
import { normalizeMobile } from '../src/utils/mobile';
import { qrPayload } from '../src/services/qr.service';
import { createQrToken, isValidQrToken } from '../src/utils/tokens';

describe('mobile normalization', () => {
  it('turns a 10-digit Indian mobile into E.164', () => {
    expect(normalizeMobile('98765 43210')).toBe('+919876543210');
    expect(normalizeMobile('+91-98765-43210')).toBe('+919876543210');
    expect(normalizeMobile('09876543210')).toBe('+919876543210');
  });

  it('rejects values that are not phone numbers', () => {
    expect(normalizeMobile('12345')).toBeNull();
    expect(normalizeMobile('not-a-phone')).toBeNull();
  });
});

describe('QR payload', () => {
  it('contains only the signed token', () => {
    const token = createQrToken();
    expect(qrPayload(token)).toBe(token);
    expect(token.includes('@')).toBe(false);
    expect(isValidQrToken(token)).toBe(true);
    expect(isValidQrToken(`${token}x`)).toBe(false);
    expect(isValidQrToken('not-a-token')).toBe(false);
  });
});
