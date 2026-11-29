import QRCode from 'qrcode';

/** The QR payload is only the opaque token. Personal data stays on the server. */
export function qrPayload(token: string): string {
  return token;
}

export async function qrPng(token: string): Promise<Buffer> {
  return QRCode.toBuffer(qrPayload(token), {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 320,
    color: { dark: '#063D32', light: '#FFFFFF' },
  });
}

export async function qrDataUrl(token: string): Promise<string> {
  const png = await qrPng(token);
  return `data:image/png;base64,${png.toString('base64')}`;
}
