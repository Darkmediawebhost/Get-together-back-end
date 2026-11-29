import { Queue, type ConnectionOptions } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { getRedis } from '../config/redis';
import { runBadgeJobWithRetry } from './processor';

export const BADGE_QUEUE_NAME = 'badge-pdf';

let queue: Queue | null = null;

export function getBadgeQueue(): Queue | null {
  const connection = getRedis();
  if (!connection) return null;
  if (!queue) {
    queue = new Queue(BADGE_QUEUE_NAME, {
      connection: connection as unknown as ConnectionOptions,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: 1000,
        removeOnFail: 1000,
      },
    });
  }
  return queue;
}

export async function enqueueBadgeJob(badgeJobId: string, mode: 'inline' | 'bullmq'): Promise<void> {
  if (mode === 'inline' || !env().REDIS_URL) {
    setImmediate(() => {
      void runBadgeJobWithRetry(badgeJobId).catch((err) => {
        logger.error({ err, badgeJobId }, 'inline badge job failed');
      });
    });
    return;
  }

  const badgeQueue = getBadgeQueue();
  if (!badgeQueue) {
    throw new Error('Redis is not configured');
  }
  await badgeQueue.add('generate', { badgeJobId }, { jobId: badgeJobId });
}

export async function closeBadgeQueue(): Promise<void> {
  if (!queue) return;
  const current = queue;
  queue = null;
  await current.close();
}
