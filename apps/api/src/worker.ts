import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createLogger } from './config/logger.js';
import { startMetricsServer } from './metrics/metrics.js';
import { WorkerModule } from './worker/worker.module.js';

const app = await NestFactory.createApplicationContext(WorkerModule, { logger: createLogger() });
app.enableShutdownHooks();
startMetricsServer();
