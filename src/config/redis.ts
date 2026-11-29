import IORedis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let connection: IORedis | null = null;

export function getRedis(): IORedis | null {
  const url = env().REDIS_URL;
  if (!url) return null;
  if (!connection) {
    connection = new IORedis(url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
    connection.on('error', (err) => {
      logger.error({ err }, 'Redis connection error');
    });
  }
  return connection;
}

export async function closeRedis(): Promise<void> {
  if (!connection) return;
  const current = connection;
  connection = null;
  current.disconnect();
}
