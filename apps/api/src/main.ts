import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { getEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { configureApp } from './configure-app.js';
import { startMetricsServer } from './metrics/metrics.js';

const app = await NestFactory.create(AppModule, { logger: createLogger() });
configureApp(app);
await app.listen(getEnv().PORT ?? getEnv().API_PORT);
startMetricsServer();
