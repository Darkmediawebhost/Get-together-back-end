import { Participant } from '../models/Participant';
import { AppError } from '../utils/AppError';
import { escapeRegex } from '../utils/strings';
import { isValidQrToken } from '../utils/tokens';

interface CheckInPreviewSource {
  _id: { toString(): string };
  registrationId: string;
  fullName: string;
  company: string;
  location: string;
  mobileNumber: string;
  photoUrl: string;
  registrationStatus: string;
  checkedIn: boolean;
  checkInDate?: Date | null;
}

export function toCheckInPreview(participant: CheckInPreviewSource) {
  return {
    id: participant._id.toString(),
    registrationId: participant.registrationId,
    fullName: participant.fullName,
    company: participant.company,
    location: participant.location,
    mobileNumber: participant.mobileNumber,
    photoUrl: participant.photoUrl,
    registrationStatus: participant.registrationStatus,
    checkedIn: participant.checkedIn,
    checkInDate: participant.checkInDate ?? null,
  };
}

async function findByTokenOrId(input: { qrToken?: string; participantId?: string }) {
  if (input.qrToken) {
    if (!isValidQrToken(input.qrToken)) {
      throw new AppError(404, 'NOT_FOUND', 'QR code not recognized.');
    }
    return Participant.findOne({ qrToken: input.qrToken });
  }
  if (input.participantId) return Participant.findById(input.participantId);
  throw new AppError(400, 'VALIDATION_ERROR', 'Provide a QR token or a participant id.');
}

export async function verifyCheckIn(qrToken: string) {
  if (!isValidQrToken(qrToken)) throw new AppError(404, 'NOT_FOUND', 'QR code not recognized.');
  const participant = await Participant.findOne({ qrToken });
  if (!participant) throw new AppError(404, 'NOT_FOUND', 'QR code not recognized.');

  let reason: 'already_checked_in' | 'not_approved' | 'rejected' | null = null;
  if (participant.checkedIn) reason = 'already_checked_in';
  else if (participant.registrationStatus === 'rejected') reason = 'rejected';
  else if (participant.registrationStatus !== 'approved') reason = 'not_approved';

  return {
    participant: toCheckInPreview(participant),
    canCheckIn: reason === null,
    reason,
  };
}

/**
 * Check-in is a single conditional update. A second scan cannot flip the flag again;
 * it observes the existing check-in time instead.
 */
export async function confirmCheckIn(input: { qrToken?: string; participantId?: string }, adminId: string) {
  let base: Record<string, unknown>;
  if (input.qrToken) {
    if (!isValidQrToken(input.qrToken)) {
      throw new AppError(404, 'NOT_FOUND', 'QR code not recognized.');
    }
    base = { qrToken: input.qrToken };
  } else if (input.participantId) {
    base = { _id: input.participantId };
  } else {
    throw new AppError(400, 'VALIDATION_ERROR', 'Provide a QR token or a participant id.');
  }

  const now = new Date();
  const updated = await Participant.findOneAndUpdate(
    { ...base, checkedIn: false, registrationStatus: 'approved' },
    { $set: { checkedIn: true, checkInDate: now, checkedInBy: adminId } },
    { new: true },
  );
  if (updated) {
    return { result: 'checked_in' as const, participant: toCheckInPreview(updated) };
  }

  const existing = await findByTokenOrId(input);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'QR code not recognized.');
  if (existing.registrationStatus !== 'approved') {
    throw new AppError(403, 'NOT_APPROVED', 'This registration is not approved for entry.');
  }
  return { result: 'already_checked_in' as const, participant: toCheckInPreview(existing) };
}

export async function resetCheckIn(participantId: string) {
  const updated = await Participant.findByIdAndUpdate(
    participantId,
    { $set: { checkedIn: false, checkInDate: null, checkedInBy: null } },
    { new: true },
  );
  if (!updated) throw new AppError(404, 'NOT_FOUND', 'Participant not found.');
  return toCheckInPreview(updated);
}

export async function searchForCheckIn(query: string) {
  const escaped = escapeRegex(query.trim());
  const items = await Participant.find({
    $or: [
      { registrationId: { $regex: `^${escaped}`, $options: 'i' } },
      { mobileNumber: { $regex: escaped } },
      { fullName: { $regex: escaped, $options: 'i' } },
    ],
  })
    .sort({ createdAt: -1 })
    .limit(8)
    .lean();
  return items.map((item) => toCheckInPreview(item as CheckInPreviewSource));
}
