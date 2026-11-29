import { setTimeout as delay } from 'node:timers/promises';
import { BADGE_CHUNK_SIZE } from '../config/constants';
import { logger } from '../config/logger';
import { BadgeJob } from '../models/BadgeJob';
import { Participant } from '../models/Participant';
import type { BadgeLayout } from '../types/domain';
import { buildBadgeContent, mergePdfs, renderPdf, type BadgeContent } from '../services/badge-pdf.service';
import { getSettings } from '../services/settings.service';
import { writeBadgePdf } from '../services/storage.service';

export async function runBadgeJob(badgeJobId: string): Promise<void> {
  const job = await BadgeJob.findById(badgeJobId).select('+filePath');
  if (!job) throw new Error('Badge job not found');
  if (job.status === 'completed' && job.filePath) return;

  job.status = 'active';
  job.error = null;
  await job.save();

  const settingsDoc = await getSettings();
  const badgeOptions = {
    showMobile: settingsDoc.badgeConfig?.showMobile !== false,
    showCompany: settingsDoc.badgeConfig?.showCompany !== false,
    showLocation: settingsDoc.badgeConfig?.showLocation !== false,
    eventDate: settingsDoc.eventDate,
  };

  const ids = job.participantIds.map((id) => String(id));
  const parts: Uint8Array[] = [];
  let processed = 0;

  for (let offset = 0; offset < ids.length; offset += BADGE_CHUNK_SIZE) {
    const slice = ids.slice(offset, offset + BADGE_CHUNK_SIZE);
    const people = await Participant.find({ _id: { $in: slice } }).select('+qrToken +photoPublicId');
    const byId = new Map(people.map((person) => [String(person._id), person]));
    const contents: BadgeContent[] = [];
    for (const id of slice) {
      const person = byId.get(id);
      if (!person?.qrToken || !person.photoPublicId) {
        throw new Error(`Participant ${id} is missing badge data`);
      }
      contents.push(
        await buildBadgeContent(
          {
            fullName: person.fullName,
            company: person.company,
            location: person.location,
            email: person.email,
            mobileNumber: person.mobileNumber,
            registrationId: person.registrationId,
            photoUrl: person.photoUrl,
            photoPublicId: person.photoPublicId,
            qrToken: person.qrToken,
          },
          badgeOptions,
        ),
      );
    }
    parts.push(await renderPdf(contents, job.layout as BadgeLayout));
    processed += slice.length;
    job.processed = processed;
    job.progress = Math.min(99, Math.round((processed / ids.length) * 100));
    await job.save();
  }

  const merged = await mergePdfs(parts);
  const filePath = await writeBadgePdf(String(job._id), merged);
  await Participant.updateMany({ _id: { $in: ids } }, { $set: { badgeGenerated: true } });
  job.filePath = filePath;
  job.status = 'completed';
  job.progress = 100;
  job.processed = ids.length;
  await job.save();
}

export async function runBadgeJobWithRetry(badgeJobId: string): Promise<void> {
  let last: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await runBadgeJob(badgeJobId);
      return;
    } catch (err) {
      last = err;
      logger.warn({ err, attempt, badgeJobId }, 'badge job attempt failed');
      if (attempt < 3) await delay(300 * attempt);
    }
  }
  const message = last instanceof Error ? last.message : 'Badge generation failed';
  await BadgeJob.findByIdAndUpdate(badgeJobId, { status: 'failed', error: message });
  throw last;
}
