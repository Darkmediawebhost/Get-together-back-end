import { EVENT_DATE_ISO, EVENT_NAME, SETTINGS_KEY } from '../config/constants';
import { Settings, type SettingsDocument } from '../models/Settings';
import { AppError } from '../utils/AppError';

const UNLIMITED_CAPACITY = 1_000_000_000;

const defaults = {
  key: SETTINGS_KEY,
  eventName: EVENT_NAME,
  eventDate: new Date(EVENT_DATE_ISO),
  capacity: UNLIMITED_CAPACITY,
  registrationOpen: true,
  registeredCount: 0,
  badgeConfig: { showMobile: true, showCompany: true, showLocation: true },
};

export async function ensureSettings(): Promise<void> {
  await Settings.updateOne({ key: SETTINGS_KEY }, { $setOnInsert: defaults }, { upsert: true });
  await Settings.updateOne({ key: SETTINGS_KEY, capacity: 6000 }, { $set: { capacity: UNLIMITED_CAPACITY } });
}

export async function getSettings(): Promise<SettingsDocument> {
  await ensureSettings();
  const settings = await Settings.findOne({ key: SETTINGS_KEY });
  if (!settings) throw new AppError(500, 'SETTINGS_MISSING', 'Event settings are not initialized.');
  return settings;
}

export function toSettingsDto(settings: {
  eventName: string;
  eventDate: Date;
  capacity: number;
  registrationOpen: boolean;
  registeredCount: number;
  badgeConfig?: { showMobile?: boolean | null; showCompany?: boolean | null; showLocation?: boolean | null } | null;
}) {
  const badge = settings.badgeConfig ?? {};
  return {
    eventName: settings.eventName,
    eventDate: settings.eventDate,
    capacity: settings.capacity,
    registrationOpen: settings.registrationOpen,
    registeredCount: settings.registeredCount,
    remainingCapacity: Math.max(0, settings.capacity - settings.registeredCount),
    badgeConfig: {
      showMobile: badge.showMobile !== false,
      showCompany: badge.showCompany !== false,
      showLocation: badge.showLocation !== false,
    },
  };
}

/**
 * Reserves one seat. The conditional update is atomic, so two requests
 * cannot both pass when only one seat remains.
 * Public registration also requires registrationOpen. Admin re-approval does not.
 */
export async function reserveRegistrationSlot(options?: { ignoreClosed?: boolean }): Promise<void> {
  const query: Record<string, unknown> = {
    key: SETTINGS_KEY,
    $expr: { $lt: ['$registeredCount', '$capacity'] },
  };
  if (!options?.ignoreClosed) query.registrationOpen = true;

  const updated = await Settings.findOneAndUpdate(query, { $inc: { registeredCount: 1 } }, { new: true });
  if (updated) return;

  const current = await Settings.findOne({ key: SETTINGS_KEY }).lean();
  if (!options?.ignoreClosed && !current?.registrationOpen) {
    throw new AppError(403, 'REGISTRATION_CLOSED', 'Registration is currently closed.');
  }
  throw new AppError(403, 'CAPACITY_REACHED', 'Registration is full. No seats remaining.');
}

export async function releaseRegistrationSlot(): Promise<void> {
  await Settings.updateOne(
    { key: SETTINGS_KEY, registeredCount: { $gt: 0 } },
    { $inc: { registeredCount: -1 } },
  );
}

export interface SettingsUpdate {
  eventName?: string;
  eventDate?: string;
  capacity?: number;
  registrationOpen?: boolean;
  badgeConfig?: {
    showMobile?: boolean;
    showCompany?: boolean;
    showLocation?: boolean;
  };
}

export async function updateSettings(input: SettingsUpdate): Promise<SettingsDocument> {
  const settings = await getSettings();
  if (input.eventName) settings.eventName = input.eventName;
  if (input.eventDate) {
    const eventDate = new Date(input.eventDate);
    if (Number.isNaN(eventDate.getTime())) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid event date.', [
        { field: 'eventDate', message: 'Use an ISO date such as 2026-12-03T03:30:00.000Z.' },
      ]);
    }
    settings.eventDate = eventDate;
  }
  if (input.capacity !== undefined) {
    if (input.capacity < settings.registeredCount) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Capacity cannot be lower than the ${settings.registeredCount} active registrations.`,
        [{ field: 'capacity', message: 'Capacity is below the number of active registrations.' }],
      );
    }
    settings.capacity = input.capacity;
  }
  if (input.registrationOpen !== undefined) settings.registrationOpen = input.registrationOpen;
  if (input.badgeConfig) {
    if (input.badgeConfig.showMobile !== undefined) settings.badgeConfig.showMobile = input.badgeConfig.showMobile;
    if (input.badgeConfig.showCompany !== undefined) settings.badgeConfig.showCompany = input.badgeConfig.showCompany;
    if (input.badgeConfig.showLocation !== undefined) {
      settings.badgeConfig.showLocation = input.badgeConfig.showLocation;
    }
    settings.markModified('badgeConfig');
  }
  await settings.save();
  return settings;
}
