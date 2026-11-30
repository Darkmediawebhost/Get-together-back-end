import sharp from 'sharp';
import { AppError } from '../utils/AppError';

const ALLOWED = new Set(['jpeg', 'png', 'webp']);

function invalidFile(): AppError {
  return new AppError(400, 'INVALID_FILE', 'Photo must be a JPG, PNG, or WebP image.', [
    { field: 'photo', message: 'Upload a real JPG, PNG, or WebP file.' },
  ]);
}

/**
 * Verifies the bytes are a real image, applies EXIF orientation, and re-encodes to JPEG.
 * Re-encoding strips EXIF (including GPS). The stored image is fit inside 800px and is not cropped.
 */
export async function optimizePhoto(input: Buffer): Promise<Buffer> {
  let meta: sharp.Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 20_000_000 }).metadata();
  } catch {
    throw invalidFile();
  }
  if (!meta.format || !ALLOWED.has(meta.format)) throw invalidFile();

  return sharp(input, { limitInputPixels: 20_000_000 })
    .rotate()
    .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 80 })
    .toBuffer();
}

/** Square centre crop, matching the badge preview (object-fit: cover; object-position: center). */
export async function photoForBadge(input: Buffer): Promise<Buffer> {
  return sharp(input)
    .rotate()
    .resize(800, 800, { fit: 'cover', position: 'centre' })
    .jpeg({ quality: 85 })
    .toBuffer();
}
