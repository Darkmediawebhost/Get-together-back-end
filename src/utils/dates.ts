import { AppError } from './AppError';

export function startOfTodayInKolkata(): Date {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return new Date(`${date}T00:00:00+05:30`);
}

export function formatEventDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
    .format(date)
    .toUpperCase();
}

/** Date-only values are interpreted in Asia/Kolkata so "2026-12-03" means that whole local day. */
export function parseFilterDate(value: string, bound: 'start' | 'end'): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const time = bound === 'start' ? '00:00:00.000' : '23:59:59.999';
    return new Date(`${value}T${time}+05:30`);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid date filter.', [
      { field: bound === 'start' ? 'from' : 'to', message: 'Use YYYY-MM-DD or an ISO date.' },
    ]);
  }
  return parsed;
}
