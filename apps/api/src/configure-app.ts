import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { getEnv } from './config/env.js';

/** Shared by the server and the integration tests so both run the same HTTP setup. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: getEnv().WEB_ORIGIN, credentials: true });
  app.enableShutdownHooks();
}
