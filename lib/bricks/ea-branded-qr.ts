import QRCode from 'qrcode';

export function validateQrDestination(raw: string): string {
  const input = raw.trim();
  if (!input || input.length > 512 || /[\u0000-\u001f\u007f]/.test(input)) throw new Error('Enter a valid website link (up to 512 characters).');
  let url: URL;
  try { url = new URL(input); } catch { throw new Error('Enter a complete https:// or http:// link.'); }
  if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error('Only HTTP or HTTPS links without embedded credentials are supported.');
  if (url.href.length > 512) throw new Error('The normalized link is too long.');
  return url.href;
}

export function qrFilename(label: string, extension: 'png' | 'svg'): string {
  return (label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/g, '') || 'ea-qr') + '.' + extension;
}

export async function createQrArtwork(raw: string) {
  const destination = validateQrDestination(raw);
  const options = { errorCorrectionLevel: 'H' as const, margin: 4, scale: 12, color: { dark: '#000000', light: '#ffffff' } };
  const [png, svg] = await Promise.all([
    QRCode.toDataURL(destination, options),
    QRCode.toString(destination, { ...options, type: 'svg' }),
  ]);
  return { destination, png, svg };
}
