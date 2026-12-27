import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { getEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { configureApp } from './configure-app.js';
import { startMetricsServer } from './metrics/metrics.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: createLogger() });
  configureApp(app);
  await app.listen(getEnv().PORT ?? getEnv().API_PORT);
  startMetricsServer();
}

// Not awaited: Vercel only starts the server once this file has finished loading.
void bootstrap();
