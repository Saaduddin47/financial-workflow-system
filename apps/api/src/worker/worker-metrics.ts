import { readFile } from 'node:fs/promises';
import { Injectable } from '@nestjs/common';
import { Gauge } from 'prom-client';
import { getEnv } from '../config/env.js';
import { MAX_ATTEMPTS } from '../notifications/email-sender.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Numbers about waiting work. They are counted each time the monitoring asks for them. */
@Injectable()
export class WorkerMetrics {
  constructor(prisma: PrismaService) {
    const unsent = { emailedAt: null, readAt: null, user: { isActive: true } };
    gauge('finance_emails_waiting', 'Notifications that still have to be emailed', () =>
      prisma.notification.count({ where: { ...unsent, emailAttempts: { lt: MAX_ATTEMPTS } } }),
    );
    gauge('finance_emails_given_up', 'Notifications that could not be emailed at all', () =>
      prisma.notification.count({ where: { ...unsent, emailAttempts: { gte: MAX_ATTEMPTS } } }),
    );
    gauge('finance_approvals_overdue', 'Approvals past their deadline', () =>
      prisma.approvalStep.count({ where: { status: 'PENDING', dueAt: { lt: new Date() } } }),
    );
    const { BACKUP_STATUS_FILE: file } = getEnv();
    if (file) {
      gauge('finance_backup_last_success_timestamp_seconds', 'When the last backup finished', () =>
        readTimestamp(file),
      );
    }
  }
}

function gauge(name: string, help: string, read: () => Promise<number>): void {
  new Gauge({
    name,
    help,
    async collect() {
      this.set(await read());
    },
  });
}

/** Zero when there has never been a backup, so the alert for old backups fires. */
async function readTimestamp(file: string): Promise<number> {
  const text = await readFile(file, 'utf8').catch(() => '');
  return Number(text.trim()) || 0;
}
