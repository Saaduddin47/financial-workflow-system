import { Injectable } from '@nestjs/common';
import {
  type AuditItem,
  type AuditQuery,
  COMPANY_TIME_ZONE,
  FINANCIAL_ENTITIES,
  type Page,
  type SessionUser,
} from '@finance/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AuditReader {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AuditQuery, viewer: SessionUser): Promise<Page<AuditItem>> {
    const { search, entityType, entityId, from, to, page, pageSize } = query;
    const where: Prisma.AuditLogWhereInput = {
      AND: [
        // Accounts and sign-ins are for administrators only.
        viewer.role === 'ADMIN' ? {} : { entityType: { in: [...FINANCIAL_ENTITIES] } },
        { entityType, entityId },
        search ? { actor: { fullName: { contains: search, mode: 'insensitive' } } } : {},
      ],
      createdAt: {
        gte: from ? startOfDay(from) : undefined,
        lt: to ? startOfDay(to, 1) : undefined,
      },
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, fullName: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const shared = await this.submittedExpenses(rows);
    const items = rows.map((row): AuditItem => {
      const isPrivate =
        row.entityType === 'Expense' &&
        row.actorId !== viewer.id &&
        !shared.has(row.entityId ?? '');
      return {
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        actor: row.actor,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        before: isPrivate ? null : row.before,
        after: isPrivate ? null : row.after,
        ipAddress: viewer.role === 'ADMIN' ? row.ipAddress : null,
        isPrivate,
      };
    });
    return { items, total, page, pageSize };
  }

  /** Drafts are private everywhere else, so their contents must not leak out through the log. */
  private async submittedExpenses(
    rows: { entityType: string; entityId: string | null }[],
  ): Promise<Set<string>> {
    const ids = rows.flatMap((row) =>
      row.entityType === 'Expense' && row.entityId ? [row.entityId] : [],
    );
    const expenses = await this.prisma.expense.findMany({
      where: { id: { in: ids }, status: { not: 'DRAFT' } },
      select: { id: true },
    });
    return new Set(expenses.map(({ id }) => id));
  }
}

/** The moment a calendar day begins in the company's time zone. */
export function startOfDay(date: string, plusDays = 0): Date {
  const midnightUtc = new Date(`${date}T00:00:00Z`);
  midnightUtc.setUTCDate(midnightUtc.getUTCDate() + plusDays);
  const name = new Intl.DateTimeFormat('en-US', {
    timeZone: COMPANY_TIME_ZONE,
    timeZoneName: 'longOffset',
  })
    .formatToParts(midnightUtc)
    .find((part) => part.type === 'timeZoneName')?.value;
  const [, sign, hours, minutes] = /GMT([+-])(\d{2}):(\d{2})/.exec(name ?? '') ?? [];
  const offset = (Number(hours ?? 0) * 60 + Number(minutes ?? 0)) * (sign === '-' ? -1 : 1);
  return new Date(midnightUtc.getTime() - offset * 60_000);
}
