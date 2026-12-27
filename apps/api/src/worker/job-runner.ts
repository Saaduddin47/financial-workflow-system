import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { ApprovalFlow } from '../approvals/approval-flow.js';
import { getEnv } from '../config/env.js';
import { jobLastSuccess, jobRuns } from '../metrics/metrics.js';
import { EmailSender } from '../notifications/email-sender.js';

const QUEUE = 'maintenance';

/**
 * Runs the regular background jobs. Redis only keeps the timetable, and the work itself is found
 * in the database, so losing Redis delays a job but never loses one.
 */
@Injectable()
export class JobRunner implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(JobRunner.name);
  private readonly jobs: Record<string, { every: number; run: () => Promise<number> }>;
  private queue?: Queue;
  private worker?: Worker;

  constructor(flow: ApprovalFlow, emails: EmailSender) {
    this.jobs = {
      'send-emails': { every: 10_000, run: () => emails.sendPending() },
      'escalate-approvals': { every: 60_000, run: () => flow.escalateOverdue() },
    };
  }

  async onApplicationBootstrap(): Promise<void> {
    const { REDIS_URL } = getEnv();
    if (!REDIS_URL) throw new Error('The worker needs REDIS_URL');
    const connection = { url: REDIS_URL };
    this.queue = new Queue(QUEUE, { connection });
    this.queue.on('error', (error) => this.logger.error(`Queue error: ${error.message}`));
    for (const [name, { every }] of Object.entries(this.jobs)) {
      await this.queue.upsertJobScheduler(
        name,
        { every },
        { name, opts: { removeOnComplete: 100, removeOnFail: 500 } },
      );
    }

    this.worker = new Worker(
      QUEUE,
      async ({ name }) => {
        const count = await this.jobs[name]?.run();
        if (count) this.logger.log(`${name}: ${count} done`);
        return count;
      },
      { connection, concurrency: Object.keys(this.jobs).length },
    );
    this.worker.on('error', (error) => this.logger.error(`Worker error: ${error.message}`));
    this.worker.on('completed', ({ name }) => {
      jobRuns.inc({ job: name, result: 'success' });
      jobLastSuccess.setToCurrentTime({ job: name });
    });
    this.worker.on('failed', (job, error) => {
      jobRuns.inc({ job: job?.name ?? 'unknown', result: 'failure' });
      this.logger.error(`${job?.name} failed`, error);
    });
    this.logger.log(`Running ${Object.keys(this.jobs).join(', ')}`);
  }

  /** Lets a running job finish first. */
  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
