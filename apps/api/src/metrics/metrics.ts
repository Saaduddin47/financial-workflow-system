import { createServer } from 'node:http';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { collectDefaultMetrics, Counter, Gauge, Histogram, register } from 'prom-client';
import { getEnv } from '../config/env.js';

const requests = new Histogram({
  name: 'finance_http_request_duration_seconds',
  help: 'Time to answer HTTP requests',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});

export const jobRuns = new Counter({
  name: 'finance_job_runs_total',
  help: 'Finished background jobs',
  labelNames: ['job', 'result'],
});

export const jobLastSuccess = new Gauge({
  name: 'finance_job_last_success_timestamp_seconds',
  help: 'When each background job last succeeded',
  labelNames: ['job'],
});

export function measureRequests(request: Request, response: Response, next: NextFunction): void {
  const stop = requests.startTimer();
  response.on('finish', () => {
    // The pattern, such as /api/expenses/:id. Real paths would create endless series.
    const { path } = (request.route ?? {}) as { path?: string };
    stop({
      method: request.method,
      route: path ?? 'unmatched',
      status: response.statusCode,
    });
  });
  next();
}

/** Serves the numbers on their own port, which is never published outside the private network. */
export function startMetricsServer(): void {
  const port = getEnv().METRICS_PORT;
  if (!port) return;
  collectDefaultMetrics();
  const logger = new Logger('Metrics');
  createServer((_request, response) => {
    register
      .metrics()
      .then((text) => response.setHeader('Content-Type', register.contentType).end(text))
      .catch((error: unknown) => {
        logger.error('Could not collect metrics', error);
        response.writeHead(500).end();
      });
  })
    .listen(port, () => logger.log(`Metrics on port ${port}`))
    .unref();
}
