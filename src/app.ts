import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { corsOrigins, env } from './config/env';
import { logger } from './config/logger';
import { uploadsDir } from './config/paths';
import { errorHandler } from './middleware/errorHandler';
import { globalRateLimit } from './middleware/rateLimit';
import api from './routes';
import { sendError } from './utils/http';

export function createApp() {
  const app = express();
  const config = env();

  if (config.TRUST_PROXY === '1' || config.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || corsOrigins().includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed'));
      },
      credentials: true,
    }),
  );
  app.use(
    pinoHttp({
      logger,
      autoLogging: config.NODE_ENV !== 'test',
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(globalRateLimit);
  app.use('/uploads', express.static(uploadsDir(), { maxAge: '1h' }));
  app.use('/api', api);

  if (config.NODE_ENV !== 'production') {
    app.get('/', (req, res, next) => {
      const accept = req.get('accept') ?? '';
      if (accept.includes('text/html')) {
        res.redirect(302, 'http://localhost:3000/');
        return;
      }
      next();
    });
  }

  app.use((_req, res) => {
    sendError(res, 404, 'NOT_FOUND', 'Route not found.');
  });
  app.use(errorHandler);

  return app;
}
