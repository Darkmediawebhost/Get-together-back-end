import type { RegistrationStatus } from '../types/domain';
import { Participant } from '../models/Participant';
import { startOfTodayInKolkata, parseFilterDate } from '../utils/dates';
import { AppError } from '../utils/AppError';
import { normalizeMobile } from '../utils/mobile';
import { escapeRegex } from '../utils/strings';
import { optimizePhoto } from './image.service';
import {
  getSettings,
  releaseRegistrationSlot,
  reserveRegistrationSlot,
} from './settings.service';
import { deletePhoto, uploadPhoto } from './storage.service';

export interface ParticipantFilter {
  q?: string;
  status?: RegistrationStatus;
  printed?: 'true' | 'false';
  from?: string;
  to?: string;
  checkedIn?: 'true' | 'false';
}

export function buildParticipantFilter(input: ParticipantFilter): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  if (input.status) filter.registrationStatus = input.status;
  if (input.printed === 'true') filter.badgeGenerated = true;
  if (input.printed === 'false') filter.badgeGenerated = false;
  if (input.checkedIn === 'true') filter.checkedIn = true;
  if (input.checkedIn === 'false') filter.checkedIn = false;
  if (input.from || input.to) {
    const createdAt: Record<string, Date> = {};
    if (input.from) createdAt.$gte = parseFilterDate(input.from, 'start');
    if (input.to) createdAt.$lte = parseFilterDate(input.to, 'end');
    filter.createdAt = createdAt;
  }
  const query = input.q?.trim();
  if (query) {
    const escaped = escapeRegex(query);
    filter.$or = [
      { registrationId: { $regex: `^${escaped}`, $options: 'i' } },
      { mobileNumber: { $regex: escaped } },
      { fullName: { $regex: escaped, $options: 'i' } },
      { company: { $regex: escaped, $options: 'i' } },
      { email: { $regex: `^${escaped}`, $options: 'i' } },
    ];
  }
  return filter;
}

interface ParticipantLike {
  _id: { toString(): string };
  registrationId: string;
  fullName: string;
  mobileNumber: string;
  email: string;
  company: string;
  location: string;
  photoUrl: string;
  registrationStatus: string;
  badgeGenerated: boolean;
  checkedIn: boolean;
  checkInDate?: Date | null;
  checkedInBy?: { toString(): string } | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toParticipantDto(participant: ParticipantLike) {
  return {
    id: participant._id.toString(),
    registrationId: participant.registrationId,
    fullName: participant.fullName,
    mobileNumber: participant.mobileNumber,
    email: participant.email,
    company: participant.company,
    location: participant.location,
    photoUrl: participant.photoUrl,
    registrationStatus: participant.registrationStatus,
    badgeGenerated: participant.badgeGenerated,
    checkedIn: participant.checkedIn,
    checkInDate: participant.checkInDate ?? null,
    checkedInBy: participant.checkedInBy ? participant.checkedInBy.toString() : null,
    createdAt: participant.createdAt,
    updatedAt: participant.updatedAt,
  };
}

export async function listParticipants(input: ParticipantFilter & { page: number; limit: number }) {
  const filter = buildParticipantFilter(input);
  const skip = (input.page - 1) * input.limit;
  const [items, total] = await Promise.all([
    Participant.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(input.limit).lean(),
    Participant.countDocuments(filter),
  ]);
  return {
    items: items.map((item) => toParticipantDto(item as ParticipantLike)),
    page: input.page,
    limit: input.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / input.limit)),
  };
}

export async function getParticipant(id: string) {
  const participant = await Participant.findById(id).lean();
  if (!participant) throw new AppError(404, 'NOT_FOUND', 'Participant not found.');
  return toParticipantDto(participant as ParticipantLike);
}

export async function getDashboardStats() {
  const settings = await getSettings();
  const today = startOfTodayInKolkata();
  const [total, todayCount, grouped, checkedIn, printed] = await Promise.all([
    Participant.countDocuments(),
    Participant.countDocuments({ createdAt: { $gte: today } }),
    Participant.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$registrationStatus', n: { $sum: 1 } } }]),
    Participant.countDocuments({ checkedIn: true }),
    Participant.countDocuments({ badgeGenerated: true }),
  ]);
  const byStatus = new Map(grouped.map((row) => [row._id, row.n]));
  return {
    total,
    today: todayCount,
    approved: byStatus.get('approved') ?? 0,
    pending: byStatus.get('pending') ?? 0,
    rejected: byStatus.get('rejected') ?? 0,
    checkedIn,
    printed,
    notPrinted: Math.max(0, total - printed),
    capacity: settings.capacity,
    registeredCount: settings.registeredCount,
    remainingCapacity: Math.max(0, settings.capacity - settings.registeredCount),
    registrationOpen: settings.registrationOpen,
  };
}

export async function setParticipantStatus(id: string, status: RegistrationStatus) {
  const participant = await Participant.findById(id);
  if (!participant) throw new AppError(404, 'NOT_FOUND', 'Participant not found.');
  const previous = participant.registrationStatus as RegistrationStatus;
  if (previous === status) return toParticipantDto(participant);

  if (previous !== 'rejected' && status === 'rejected') {
    participant.registrationStatus = status;
    await participant.save();
    await releaseRegistrationSlot();
    return toParticipantDto(participant);
  }

  if (previous === 'rejected' && status !== 'rejected') {
    await reserveRegistrationSlot({ ignoreClosed: true });
    try {
      participant.registrationStatus = status;
      await participant.save();
    } catch (err) {
      await releaseRegistrationSlot();
      throw err;
    }
    return toParticipantDto(participant);
  }

  participant.registrationStatus = status;
  await participant.save();
  return toParticipantDto(participant);
}

export interface ParticipantUpdate {
  fullName?: string;
  mobileNumber?: string;
  email?: string;
  company?: string;
  location?: string;
  registrationStatus?: RegistrationStatus;
  badgeGenerated?: boolean;
}

export async function updateParticipant(
  id: string,
  input: ParticipantUpdate,
  file?: Express.Multer.File,
) {
  if (!file && Object.keys(input).length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Nothing to update.');
  }
  const participant = await Participant.findById(id).select('+photoPublicId');
  if (!participant) throw new AppError(404, 'NOT_FOUND', 'Participant not found.');

  if (input.fullName) participant.fullName = input.fullName;
  if (input.company) participant.company = input.company;
  if (input.location) participant.location = input.location;
  if (input.badgeGenerated !== undefined) participant.badgeGenerated = input.badgeGenerated;

  if (input.mobileNumber) {
    const mobileNumber = normalizeMobile(input.mobileNumber);
    if (!mobileNumber) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid mobile number.', [
        { field: 'mobileNumber', message: 'Enter a valid mobile number.' },
      ]);
    }
    if (mobileNumber !== participant.mobileNumber) {
      const clash = await Participant.exists({ mobileNumber, _id: { $ne: participant._id } });
      if (clash) {
        throw new AppError(409, 'DUPLICATE_MOBILE', 'This mobile number is already registered.', [
          { field: 'mobileNumber', message: 'This mobile number is already registered.' },
        ]);
      }
      participant.mobileNumber = mobileNumber;
    }
  }

  if (input.email && input.email !== participant.email) {
    const clash = await Participant.exists({ email: input.email, _id: { $ne: participant._id } });
    if (clash) {
      throw new AppError(409, 'DUPLICATE_EMAIL', 'This email is already registered.', [
        { field: 'email', message: 'This email is already registered.' },
      ]);
    }
    participant.email = input.email;
  }

  if (file) {
    const optimized = await optimizePhoto(file.buffer);
    const uploaded = await uploadPhoto(optimized);
    const previous = participant.photoPublicId;
    participant.photoUrl = uploaded.url;
    participant.photoPublicId = uploaded.publicId;
    await participant.save();
    await deletePhoto(previous);
  } else {
    await participant.save();
  }

  if (input.registrationStatus) return setParticipantStatus(id, input.registrationStatus);
  return toParticipantDto(participant);
}

export async function deleteParticipant(id: string): Promise<void> {
  const participant = await Participant.findById(id).select('+photoPublicId');
  if (!participant) throw new AppError(404, 'NOT_FOUND', 'Participant not found.');
  const release = participant.registrationStatus !== 'rejected';
  const photoId = participant.photoPublicId;
  await participant.deleteOne();
  if (release) await releaseRegistrationSlot();
  await deletePhoto(photoId);
}
