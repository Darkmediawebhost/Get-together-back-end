import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { badgesDir, uploadsDir } from '../config/paths';
import { AppError } from '../utils/AppError';

let cloudinaryReady = false;

function useCloudinary(): boolean {
  const config = env();
  return Boolean(config.CLOUDINARY_CLOUD_NAME && config.CLOUDINARY_API_KEY && config.CLOUDINARY_API_SECRET);
}

function configureCloudinary(): void {
  if (cloudinaryReady) return;
  const config = env();
  cloudinary.config({
    cloud_name: config.CLOUDINARY_CLOUD_NAME,
    api_key: config.CLOUDINARY_API_KEY,
    api_secret: config.CLOUDINARY_API_SECRET,
    secure: true,
  });
  cloudinaryReady = true;
}

export async function ensureStorageDirs(): Promise<void> {
  await fs.mkdir(uploadsDir(), { recursive: true });
  await fs.mkdir(badgesDir(), { recursive: true });
}

export async function uploadPhoto(buffer: Buffer): Promise<{ url: string; publicId: string }> {
  await ensureStorageDirs();
  if (useCloudinary()) {
    configureCloudinary();
    const uploaded = await new Promise<{ secure_url: string; public_id: string }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: env().CLOUDINARY_FOLDER, resource_type: 'image', format: 'jpg' },
        (error, result) => {
          if (error || !result) reject(error ?? new Error('Cloudinary upload failed'));
          else resolve(result);
        },
      );
      stream.end(buffer);
    });
    return { url: uploaded.secure_url, publicId: `cloudinary:${uploaded.public_id}` };
  }

  const filename = `${crypto.randomUUID()}.jpg`;
  await fs.writeFile(path.join(uploadsDir(), filename), buffer);
  return {
    url: `${env().PUBLIC_BASE_URL}/uploads/${filename}`,
    publicId: `local:${filename}`,
  };
}

export async function deletePhoto(publicId: string | null | undefined): Promise<void> {
  if (!publicId) return;
  try {
    if (publicId.startsWith('local:')) {
      const filename = publicId.slice('local:'.length);
      if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) return;
      await fs.unlink(path.join(uploadsDir(), filename));
      return;
    }
    if (publicId.startsWith('cloudinary:') && useCloudinary()) {
      configureCloudinary();
      await cloudinary.uploader.destroy(publicId.slice('cloudinary:'.length), { resource_type: 'image' });
    }
  } catch (err) {
    logger.warn({ err }, 'photo cleanup failed');
  }
}

export async function readPhoto(publicId: string, url: string): Promise<Buffer> {
  if (publicId.startsWith('local:')) {
    const filename = publicId.slice('local:'.length);
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      throw new AppError(500, 'STORAGE_ERROR', 'Stored photo reference is invalid.');
    }
    return fs.readFile(path.join(uploadsDir(), filename));
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    throw new AppError(502, 'STORAGE_ERROR', 'The participant photo could not be loaded.');
  }
  return Buffer.from(await response.arrayBuffer());
}

export async function writeBadgePdf(jobId: string, bytes: Uint8Array): Promise<string> {
  await ensureStorageDirs();
  if (!/^[a-f\d]{24}$/i.test(jobId)) {
    throw new AppError(500, 'STORAGE_ERROR', 'Invalid badge file name.');
  }
  const filePath = path.join(badgesDir(), `${jobId}.pdf`);
  await fs.writeFile(filePath, bytes);
  return filePath;
}

export function resolveBadgePath(filePath: string): string {
  const resolved = path.resolve(filePath);
  const root = path.resolve(badgesDir());
  const relative = path.relative(root, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new AppError(500, 'STORAGE_ERROR', 'Stored badge path is invalid.');
  }
  return resolved;
}
