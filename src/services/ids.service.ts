import { REGISTRATION_PREFIX } from '../config/constants';
import { Counter } from '../models/Counter';

/** Atomic counter so two registrations can never receive the same human-readable id. */
export async function nextRegistrationId(): Promise<string> {
  const counter = await Counter.findOneAndUpdate(
    { _id: 'participant' },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  const seq = counter?.seq ?? 1;
  return `${REGISTRATION_PREFIX}${String(seq).padStart(6, '0')}`;
}
