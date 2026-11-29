import fs from 'node:fs/promises';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { enqueueBadgeJob } from '../jobs/queue';
import { BadgeJob } from '../models/BadgeJob';
import { Participant } from '../models/Participant';
import type { BadgeLayout } from '../types/domain';
import { AppError } from '../utils/AppError';
import { buildBadgeContent, renderPdf } from './badge-pdf.service';
import { getSettings } from './settings.service';
import { resolveBadgePath } from './storage.service';

function toJobDto(job: {
  _id: { toString(): string };
  status: string;
  mode: string;
  layout: string;
  total: number;
  processed: number;
  progress: number;
  error?: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: job._id.toString(),
    status: job.status,
    mode: job.mode,
    layout: job.layout,
    total: job.total,
    processed: job.processed,
    progress: job.progress,
    error: job.error ?? null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

export async function createBadgeJob(
  input: { participantIds: string[]; layout: BadgeLayout; force: boolean },
  adminId: string,
) {
  const uniqueIds = [...new Set(input.participantIds)];
  const people = await Participant.find({ _id: { $in: uniqueIds } }).select(
    'fullName registrationId registrationStatus badgeGenerated',
  );
  if (people.length !== uniqueIds.length) {
    const found = new Set(people.map((person) => String(person._id)));
    throw new AppError(
      404,
      'NOT_FOUND',
      'Some participants were not found.',
      uniqueIds.filter((id) => !found.has(id)).map((id) => ({ field: 'participantIds', message: id })),
    );
  }

  const already = people.filter((person) => person.badgeGenerated);
  if (already.length && !input.force) {
    throw new AppError(
      409,
      'REPRINT_CONFIRMATION_REQUIRED',
      'Some badges were already generated. Confirm to reprint.',
      already.map((person) => ({
        participantId: String(person._id),
        fullName: person.fullName,
        registrationId: person.registrationId,
      })),
    );
  }

  const mode = env().REDIS_URL ? 'bullmq' : 'inline';
  if (mode === 'inline' && env().NODE_ENV === 'production') {
    throw new AppError(
      503,
      'QUEUE_UNAVAILABLE',
      'Bulk badge generation needs Redis. Set REDIS_URL and run the worker.',
    );
  }

  const job = await BadgeJob.create({
    status: 'queued',
    mode,
    layout: input.layout,
    participantIds: uniqueIds,
    total: uniqueIds.length,
    processed: 0,
    progress: 0,
    force: input.force,
    createdBy: adminId,
  });

  try {
    await enqueueBadgeJob(String(job._id), mode);
  } catch (err) {
    job.status = 'failed';
    job.error = 'Queue unavailable';
    await job.save();
    logger.error({ err, jobId: job._id }, 'failed to enqueue badge job');
    throw new AppError(
      503,
      'QUEUE_UNAVAILABLE',
      'Bulk badge generation could not be queued. Check Redis and try again.',
    );
  }

  return toJobDto(job);
}

export async function listBadgeJobs(limit: number) {
  const jobs = await BadgeJob.find().sort({ createdAt: -1 }).limit(limit);
  return jobs.map((job) => toJobDto(job));
}

export async function getBadgeJob(id: string) {
  const job = await BadgeJob.findById(id);
  if (!job) throw new AppError(404, 'NOT_FOUND', 'Badge job not found.');
  return toJobDto(job);
}

export async function openBadgeFile(id: string) {
  const job = await BadgeJob.findById(id).select('+filePath');
  if (!job) throw new AppError(404, 'NOT_FOUND', 'Badge job not found.');
  if (job.status !== 'completed' || !job.filePath) {
    throw new AppError(409, 'NOT_READY', 'The badge file is not ready yet.');
  }
  const filePath = resolveBadgePath(job.filePath);
  try {
    await fs.access(filePath);
  } catch {
    throw new AppError(404, 'NOT_FOUND', 'The badge file is no longer on disk.');
  }
  return filePath;
}

export async function renderSingleBadge(participantId: string, layout: BadgeLayout, force: boolean) {
  const participant = await Participant.findById(participantId).select('+qrToken +photoPublicId');
  if (!participant) throw new AppError(404, 'NOT_FOUND', 'Participant not found.');
  if (participant.badgeGenerated && !force) {
    throw new AppError(409, 'REPRINT_CONFIRMATION_REQUIRED', 'This badge was already generated. Confirm to reprint.', [
      {
        participantId: participant._id.toString(),
        fullName: participant.fullName,
        registrationId: participant.registrationId,
      },
    ]);
  }
  if (!participant.qrToken || !participant.photoPublicId) {
    throw new AppError(500, 'STORAGE_ERROR', 'This registration is missing photo or QR data.');
  }

  const settings = await getSettings();
  const content = await buildBadgeContent(
    {
      fullName: participant.fullName,
      company: participant.company,
      location: participant.location,
      email: participant.email,
      mobileNumber: participant.mobileNumber,
      registrationId: participant.registrationId,
      photoUrl: participant.photoUrl,
      photoPublicId: participant.photoPublicId,
      qrToken: participant.qrToken,
    },
    {
      showMobile: settings.badgeConfig?.showMobile !== false,
      showCompany: settings.badgeConfig?.showCompany !== false,
      showLocation: settings.badgeConfig?.showLocation !== false,
      eventDate: settings.eventDate,
    },
  );
  const pdf = await renderPdf([content], layout);
  if (!participant.badgeGenerated) {
    participant.badgeGenerated = true;
    await participant.save();
  }
  return { pdf, registrationId: participant.registrationId };
}

/** Picks up inline jobs left behind by a restart. BullMQ jobs stay in Redis. */
export async function resumeInterruptedJobs(): Promise<void> {
  if (env().NODE_ENV === 'test') return;
  const cutoff = new Date(Date.now() - 30_000);
  const stuck = await BadgeJob.find({
    mode: 'inline',
    status: { $in: ['queued', 'active'] },
    updatedAt: { $lt: cutoff },
  });
  for (const job of stuck) {
    job.status = 'queued';
    await job.save();
    await enqueueBadgeJob(String(job._id), 'inline');
    logger.info({ jobId: job._id }, 'resumed inline badge job');
  }
}
