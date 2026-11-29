import '../config/load-env';
import { connectDB } from '../config/db';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { startBadgeWorker } from './badge.worker';
import { ensureSettings } from '../services/settings.service';

async function main() {
  if (!env().REDIS_URL) {
    logger.error('REDIS_URL is required to run the badge worker');
    process.exit(1);
  }
  await connectDB(env().MONGODB_URI);
  await ensureSettings();
  const worker = startBadgeWorker();
  if (!worker) process.exit(1);
}

if (require.main === module) {
  main().catch((err) => {
    logger.error({ err }, 'worker failed to start');
    process.exit(1);
  });
}
