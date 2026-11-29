import sharp from 'sharp';
import { logger } from '../config/logger';
import { Participant } from '../models/Participant';
import { AppError } from '../utils/AppError';
import { normalizeMobile } from '../utils/mobile';
import { duplicateError } from '../utils/mongo';
import { safeEqual } from '../utils/strings';
import { createAccessKey, createQrToken } from '../utils/tokens';
import { nextRegistrationId } from './ids.service';
import { optimizePhoto } from './image.service';
import { qrDataUrl } from './qr.service';
import {
  ensureSettings,
  releaseRegistrationSlot,
  reserveRegistrationSlot,
} from './settings.service';
import { deletePhoto, uploadPhoto } from './storage.service';

export interface RegisterInput {
  fullName: string;
  mobileNumber: string;
  email: string;
  company: string;
  location: string;
}

async function blankPortrait(): Promise<Buffer> {
  return sharp({
    create: { width: 640, height: 640, channels: 3, background: { r: 232, g: 242, b: 236 } },
  }).jpeg().toBuffer();
}

export async function registerParticipant(input: RegisterInput, file: Express.Multer.File | undefined) {
  const mobileNumber = normalizeMobile(input.mobileNumber);
  if (!mobileNumber) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid mobile number.', [
      { field: 'mobileNumber', message: 'Enter a valid mobile number with 10 to 15 digits.' },
    ]);
  }
  const email = input.email.toLowerCase();
  const optimized = file ? await optimizePhoto(file.buffer) : await blankPortrait();

  const existing = await Participant.findOne({ $or: [{ mobileNumber }, { email }] })
    .select('mobileNumber email')
    .lean();
  if (existing?.mobileNumber === mobileNumber) {
    throw new AppError(409, 'DUPLICATE_MOBILE', 'This mobile number is already registered.', [
      { field: 'mobileNumber', message: 'This mobile number is already registered.' },
    ]);
  }
  if (existing?.email === email) {
    throw new AppError(409, 'DUPLICATE_EMAIL', 'This email is already registered.', [
      { field: 'email', message: 'This email is already registered.' },
    ]);
  }

  await ensureSettings();
  await reserveRegistrationSlot();

  let uploaded: { url: string; publicId: string } | null = null;
  let createdId: string | null = null;
  try {
    uploaded = await uploadPhoto(optimized);
    const registrationId = await nextRegistrationId();
    const qrToken = createQrToken();
    const accessKey = createAccessKey();
    const participant = await Participant.create({
      registrationId,
      fullName: input.fullName,
      mobileNumber,
      email,
      company: input.company,
      location: input.location,
      photoUrl: uploaded.url,
      photoPublicId: uploaded.publicId,
      qrToken,
      accessToken: accessKey,
      registrationStatus: 'pending',
    });
    createdId = participant._id.toString();
    const qrCodeDataUrl = await qrDataUrl(qrToken);
    logger.info({ registrationId }, 'participant registered');
    return {
      fullName: participant.fullName,
      registrationId: participant.registrationId,
      qrCodeDataUrl,
      accessKey,
    };
  } catch (err) {
    if (createdId) {
      await Participant.deleteOne({ _id: createdId }).catch((cleanupError) => {
        logger.error({ err: cleanupError }, 'failed to roll back participant');
      });
    }
    await releaseRegistrationSlot().catch((cleanupError) => {
      logger.error({ err: cleanupError }, 'failed to release registration slot');
    });
    if (uploaded) await deletePhoto(uploaded.publicId);
    throw duplicateError(err) ?? err;
  }
}

/** Returns only the registrant's own name, id, and QR. The access key is the secret from registration. */
export async function getPublicRegistration(registrationId: string, key: string) {
  const doc = await Participant.findOne({ registrationId: registrationId.toUpperCase() }).select(
    '+accessToken +qrToken',
  );
  if (!doc || !safeEqual(doc.accessToken, key)) {
    safeEqual(key, key.padEnd(32, '0'));
    throw new AppError(404, 'NOT_FOUND', 'Registration not found.');
  }
  return {
    fullName: doc.fullName,
    registrationId: doc.registrationId,
    qrCodeDataUrl: await qrDataUrl(doc.qrToken),
  };
}
