import fs from 'node:fs';
import { getAdmin } from '../middleware/auth';
import {
  createBadgeJob,
  getBadgeJob,
  listBadgeJobs,
  openBadgeFile,
  renderSingleBadge,
} from '../services/badge-job.service';
import type { BadgeLayout } from '../types/domain';
import { asyncHandler } from '../utils/asyncHandler';
import { sendOk } from '../utils/http';

export const createJob = asyncHandler(async (req, res) => {
  const admin = getAdmin(req);
  const job = await createBadgeJob(req.body, admin.sub);
  sendOk(res, job, 202);
});

export const listJobs = asyncHandler(async (req, res) => {
  const limit = Number(req.query.limit ?? 20);
  sendOk(res, await listBadgeJobs(limit));
});

export const jobStatus = asyncHandler(async (req, res) => {
  sendOk(res, await getBadgeJob(req.params.jobId));
});

export const downloadJob = asyncHandler(async (req, res) => {
  const filePath = await openBadgeFile(req.params.jobId);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="badges-${req.params.jobId}.pdf"`);
  res.setHeader('Cache-Control', 'private, no-store');
  fs.createReadStream(filePath).pipe(res);
});

export const singlePdf = asyncHandler(async (req, res) => {
  const query = req.query as { layout?: BadgeLayout; force?: string };
  const force = query.force === 'true' || query.force === '1';
  const { pdf, registrationId } = await renderSingleBadge(
    req.params.participantId,
    query.layout ?? 'native',
    force,
  );
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="badge-${registrationId}.pdf"`);
  res.setHeader('Content-Length', String(pdf.length));
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(Buffer.from(pdf));
});
