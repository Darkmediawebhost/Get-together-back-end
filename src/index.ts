import './config/load-env';
import { createApp } from './app';
import { connectDB, disconnectDB } from './config/db';
import { env, corsOrigins } from './config/env';
import { logger } from './config/logger';
import { closeRedis } from './config/redis';
import { startBadgeWorker, stopBadgeWorker } from './jobs/badge.worker';
import { closeBadgeQueue } from './jobs/queue';
import { resumeInterruptedJobs } from './services/badge-job.service';
import { ensureSettings } from './services/settings.service';
import { ensureStorageDirs } from './services/storage.service';

function shouldStartWorker(): boolean {
  if (!env().REDIS_URL) return false;
  if (env().START_WORKER === 'true') return true;
  if (env().START_WORKER === 'false') return false;
  return env().NODE_ENV === 'development';
}

async function main() {
  const config = env();
  await connectDB(config.MONGODB_URI);
  await ensureSettings();
  await ensureStorageDirs();
  await resumeInterruptedJobs();

  if (config.NODE_ENV === 'production' && corsOrigins().some((origin) => origin.includes('localhost'))) {
    logger.warn('CORS_ORIGINS still includes localhost');
  }

  const worker = shouldStartWorker() ? startBadgeWorker() : null;
  const server = createApp().listen(config.PORT, () => {
    logger.info(
      { port: config.PORT, queue: config.REDIS_URL ? 'redis' : 'inline', worker: Boolean(worker) },
      'API listening',
    );
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down');
    const timer = setTimeout(() => process.exit(1), 10_000);
    timer.unref();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await stopBadgeWorker();
    await closeBadgeQueue();
    await disconnectDB();
    await closeRedis();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (err) => {
    logger.error({ err }, 'unhandled rejection');
  });
}

if (require.main === module) {
  main().catch((err) => {
    logger.error({ err }, 'failed to start');
    process.exit(1);
  });
}
