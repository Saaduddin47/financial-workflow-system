import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { getEnv } from './config/env.js';
import { measureRequests } from './metrics/metrics.js';

/** Shared by the server and the integration tests so both run the same HTTP setup. */
export function configureApp(app: INestApplication): void {
  // Without this, everyone behind the web server would share one address and one login limit.
  (app as NestExpressApplication).set('trust proxy', getEnv().TRUSTED_PROXIES);
  app.use(measureRequests);
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: getEnv().WEB_ORIGIN, credentials: true });
  app.enableShutdownHooks();
}
