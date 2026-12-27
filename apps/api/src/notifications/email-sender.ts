import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { getEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { notificationLink } from './notifications.service.js';

const BATCH = 20;
export const MAX_ATTEMPTS = 10;

@Injectable()
export class EmailSender implements OnModuleDestroy {
  private readonly logger = new Logger(EmailSender.name);
  private readonly transport = createTransport({
    host: getEnv().SMTP_HOST,
    port: getEnv().SMTP_PORT,
    pool: true,
    auth: getEnv().SMTP_USER
      ? { user: getEnv().SMTP_USER, pass: getEnv().SMTP_PASSWORD }
      : undefined,
  });

  constructor(private readonly prisma: PrismaService) {}

  onModuleDestroy(): void {
    this.transport.close();
  }

  /** Emails waiting notifications and returns how many were sent. */
  async sendPending(): Promise<number> {
    if (!getEnv().SMTP_HOST) return 0;
    let total = 0;
    for (;;) {
      const ids = await this.claim();
      const sent = await this.send(ids);
      total += sent;
      // When a whole batch fails, the mail server is probably down. The next run tries again.
      if (ids.length < BATCH || sent === 0) return total;
    }
  }

  private async send(ids: string[]): Promise<number> {
    let sent = 0;
    for (const id of ids) {
      const notification = await this.prisma.notification.findUnique({
        where: { id },
        include: { user: { select: { email: true, fullName: true } } },
      });
      if (!notification) continue;
      const { title, body, user } = notification;
      const link = `${getEnv().WEB_ORIGIN}${notificationLink(notification) ?? ''}`;
      try {
        await this.transport.sendMail({
          from: { name: 'Financial Workflow', address: getEnv().MAIL_FROM },
          to: { name: user.fullName, address: user.email },
          subject: title,
          // Plain text, so nothing a person typed can become markup in the email.
          text: `Hello ${user.fullName},\n\n${title}.\n${body}\n\nOpen it: ${link}\n`,
        });
        await this.prisma.notification.update({
          where: { id },
          data: { emailedAt: new Date() },
        });
        sent += 1;
      } catch (error) {
        this.logger.error(`Could not email notification ${id}`, error);
      }
    }
    return sent;
  }

  /**
   * Reserves a batch by moving its next attempt into the future, so two workers never pick the
   * same row. If sending fails or the worker stops, the row becomes due again by itself. The wait
   * doubles each time, starting at one minute.
   */
  private async claim(): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "Notification" SET
        "nextEmailAt" = now() + interval '1 minute' * power(2, "emailAttempts"),
        "emailAttempts" = "emailAttempts" + 1
      WHERE "id" IN (
        SELECT n."id" FROM "Notification" n JOIN "User" u ON u."id" = n."userId"
        WHERE n."emailedAt" IS NULL AND n."readAt" IS NULL AND n."nextEmailAt" <= now()
          AND n."emailAttempts" < ${MAX_ATTEMPTS} AND u."isActive"
        ORDER BY n."createdAt"
        LIMIT ${BATCH}
        FOR UPDATE OF n SKIP LOCKED
      )
      RETURNING "id"`;
    return rows.map((row) => row.id);
  }
}
