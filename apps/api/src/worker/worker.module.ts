import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { JobRunner } from './job-runner.js';
import { WorkerMetrics } from './worker-metrics.js';

@Module({
  imports: [PrismaModule, AuditModule, ApprovalsModule, NotificationsModule],
  providers: [JobRunner, WorkerMetrics],
})
export class WorkerModule {}
