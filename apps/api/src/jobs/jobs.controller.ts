import { createHash, timingSafeEqual } from 'node:crypto';
import { Controller, Get, Headers, UnauthorizedException } from '@nestjs/common';
import { ApprovalFlow } from '../approvals/approval-flow.js';
import { Public } from '../auth/auth.decorators.js';
import { getEnv } from '../config/env.js';
import { EmailSender } from '../notifications/email-sender.js';

const digest = (text: string) => createHash('sha256').update(text).digest();

/** Does the worker's jobs once. Vercel calls this on a schedule, because no worker runs there. */
@Public()
@Controller('jobs')
export class JobsController {
  constructor(
    private readonly flow: ApprovalFlow,
    private readonly emails: EmailSender,
  ) {}

  @Get('run')
  async run(@Headers('authorization') authorization = ''): Promise<Record<string, number>> {
    const secret = getEnv().CRON_SECRET;
    if (!secret || !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
      throw new UnauthorizedException();
    }
    const escalated = await this.flow.escalateOverdue();
    return { escalated, emailed: await this.emails.sendPending() };
  }
}
