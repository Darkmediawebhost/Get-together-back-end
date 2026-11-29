/**
 * Normalizes a phone number to E.164.
 * A 10-digit Indian mobile becomes +91XXXXXXXXXX.
 * Returns null when the value cannot be a real phone number.
 */
export function normalizeMobile(input: string): string | null {
  const compact = input.trim().replace(/[\s().-]/g, '');
  let digits = compact.startsWith('+') ? compact.slice(1) : compact;
  digits = digits.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.length < 11 || digits.length > 15) return null;
  return `+${digits}`;
}

export function formatMobileDisplay(e164: string): string {
  if (e164.startsWith('+91') && e164.length === 13) {
    const local = e164.slice(3);
    return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  }
  return e164;
}
