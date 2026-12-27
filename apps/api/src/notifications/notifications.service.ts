import { Injectable } from '@nestjs/common';
import type { NotificationList, SessionUser } from '@finance/shared';
import type { NotificationType } from '../generated/prisma/client.js';
import { type DbClient, PrismaService } from '../prisma/prisma.service.js';

const RECENT = 30;

export interface NewNotification {
  type: NotificationType;
  title: string;
  body: string;
  expenseId?: string;
  /** The page to open, when it is not the expense. */
  link?: string;
}

export const notificationLink = (row: { link: string | null; expenseId: string | null }) =>
  row.link ?? (row.expenseId ? `/expenses/${row.expenseId}` : null);

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Pass the open transaction, so people only hear about changes that were really saved. The
   * worker picks the rows up from the table and emails them.
   */
  async send(tx: DbClient, userIds: string[], notification: NewNotification): Promise<void> {
    await tx.notification.createMany({
      data: [...new Set(userIds)].map((userId) => ({ ...notification, userId })),
    });
  }

  /** Clears requests to approve that no longer need an answer. */
  async resolveApprovals(tx: DbClient, expenseId: string): Promise<void> {
    await tx.notification.updateMany({
      where: { expenseId, type: 'APPROVAL_NEEDED', readAt: null },
      data: { readAt: new Date() },
    });
  }

  async list(viewer: SessionUser): Promise<NotificationList> {
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId: viewer.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: RECENT,
      }),
      this.prisma.notification.count({ where: { userId: viewer.id, readAt: null } }),
    ]);
    return {
      unread,
      items: rows.map(({ id, type, title, body, expenseId, link, readAt, createdAt }) => ({
        id,
        type,
        title,
        body,
        expenseId,
        link: notificationLink({ link, expenseId }),
        read: readAt !== null,
        createdAt: createdAt.toISOString(),
      })),
    };
  }

  /** Marks one as read, or all of them. Other people's notifications are left alone. */
  async markRead(viewer: SessionUser, id?: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { id, userId: viewer.id, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
