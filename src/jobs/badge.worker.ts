import { Worker, type ConnectionOptions } from 'bullmq';
import { logger } from '../config/logger';
import { getRedis } from '../config/redis';
import { BadgeJob } from '../models/BadgeJob';
import { BADGE_QUEUE_NAME } from './queue';
import { runBadgeJob } from './processor';

let worker: Worker | null = null;

export function startBadgeWorker(): Worker | null {
  const connection = getRedis();
  if (!connection) {
    logger.warn('REDIS_URL is not set; badge worker was not started');
    return null;
  }
  if (worker) return worker;

  worker = new Worker(
    BADGE_QUEUE_NAME,
    async (job) => {
      await runBadgeJob(String(job.data.badgeJobId));
    },
    { connection: connection as unknown as ConnectionOptions, concurrency: 1 },
  );

  worker.on('failed', (job, err) => {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 1;
    logger.error({ err, jobId: job.id, attemptsMade: job.attemptsMade }, 'badge worker attempt failed');
    if (job.attemptsMade >= maxAttempts) {
      void BadgeJob.findByIdAndUpdate(job.data.badgeJobId, {
        status: 'failed',
        error: err.message,
      });
    }
  });

  worker.on('error', (err) => {
    logger.error({ err }, 'badge worker error');
  });

  logger.info('badge worker started');
  return worker;
}

export async function stopBadgeWorker(): Promise<void> {
  if (!worker) return;
  const current = worker;
  worker = null;
  await current.close();
}
