import mongoose from 'mongoose';
import { logger } from './logger';

export async function connectDB(uri: string): Promise<void> {
  mongoose.set('strictQuery', true);
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  await mongoose.connect(uri);
  logger.info('MongoDB connected');
}

export async function disconnectDB(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
