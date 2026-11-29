import { z } from 'zod';
import { sanitizeText } from '../utils/strings';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

function requiredText(min: number, max: number, message: string) {
  return z
    .string()
    .trim()
    .min(min, message)
    .max(max)
    .transform((value) => sanitizeText(value))
    .refine((value) => value.length >= min, message);
}

export const registerSchema = z.object({
  fullName: requiredText(2, 80, 'Enter your full name'),
  mobileNumber: z.string().trim().min(8, 'Enter a valid mobile number').max(20),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(120),
  company: requiredText(1, 80, 'Enter your company'),
  location: requiredText(1, 80, 'Enter your location'),
});

export const loginSchema = z
  .object({
    username: z.string().trim().min(1, 'Enter your username').max(80).optional(),
    email: z.string().trim().toLowerCase().email('Enter a valid email').optional(),
    password: z.string().min(1, 'Enter your password').max(200),
  })
  .refine((value) => Boolean(value.username || value.email), {
    message: 'Enter your username',
    path: ['username'],
  });

export const registrationIdParam = z.object({
  registrationId: z.string().regex(/^PJG26-\d{6}$/i, 'Registration not found'),
});

export const idParam = z.object({
  id: objectId,
});

export const participantIdParam = z.object({
  participantId: objectId,
});

export const jobIdParam = z.object({
  jobId: objectId,
});

export const listParticipantsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(80).optional(),
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  printed: z.enum(['true', 'false']).optional(),
  from: z.string().trim().min(1).optional(),
  to: z.string().trim().min(1).optional(),
  checkedIn: z.enum(['true', 'false']).optional(),
});

export const exportQuery = z.object({
  format: z.enum(['csv', 'xlsx']).default('csv'),
  q: z.string().trim().max(80).optional(),
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  printed: z.enum(['true', 'false']).optional(),
  from: z.string().trim().min(1).optional(),
  to: z.string().trim().min(1).optional(),
  checkedIn: z.enum(['true', 'false']).optional(),
});

export const updateParticipantSchema = z.object({
  fullName: requiredText(2, 80, 'Enter a full name').optional(),
  mobileNumber: z.string().trim().min(8).max(20).optional(),
  email: z.string().trim().toLowerCase().email().max(120).optional(),
  company: requiredText(1, 80, 'Enter a company').optional(),
  location: requiredText(1, 80, 'Enter a location').optional(),
  registrationStatus: z.enum(['pending', 'approved', 'rejected']).optional(),
  badgeGenerated: z.boolean().optional(),
});

export const badgeJobSchema = z.object({
  participantIds: z.array(objectId).min(1).max(6000),
  layout: z.enum(['native', 'a4-1', 'a4-4', 'a4-6']).default('a4-4'),
  force: z.boolean().optional().default(false),
});

export const singleBadgeQuery = z.object({
  layout: z.enum(['native', 'a4-1', 'a4-4', 'a4-6']).default('native'),
  force: z.enum(['true', 'false', '1', '0']).optional(),
});

export const verifyTokenSchema = z.object({
  qrToken: z.string().min(20).max(300),
});

export const checkInTokenSchema = z
  .object({
    qrToken: z.string().min(20).max(300).optional(),
    participantId: objectId.optional(),
  })
  .refine((value) => Boolean(value.qrToken || value.participantId), {
    message: 'Provide a QR token or a participant id',
  });

export const resetCheckInSchema = z.object({
  participantId: objectId,
});

export const searchQuery = z.object({
  q: z.string().trim().min(2, 'Enter at least 2 characters').max(80),
});

export const registrationLookupQuery = z.object({
  key: z.string().min(20).max(200),
});

export const updateSettingsSchema = z
  .object({
    eventName: requiredText(3, 120, 'Enter the event name').optional(),
    eventDate: z.string().trim().min(4).optional(),
    capacity: z.coerce.number().int().min(1).max(100000).optional(),
    registrationOpen: z.boolean().optional(),
    badgeConfig: z
      .object({
        showMobile: z.boolean().optional(),
        showCompany: z.boolean().optional(),
        showLocation: z.boolean().optional(),
      })
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const createAdminSchema = z.object({
  name: requiredText(2, 80, 'Enter a name'),
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
  role: z.enum(['superadmin', 'admin', 'scanner']),
});

export const updateAdminSchema = z
  .object({
    name: requiredText(2, 80, 'Enter a name').optional(),
    email: z.string().trim().toLowerCase().email().max(120).optional(),
    password: z.string().min(8).max(72).optional(),
    role: z.enum(['superadmin', 'admin', 'scanner']).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const listJobsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
