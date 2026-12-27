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
import { formatReference } from '../common/reference.js';
import { PrismaService } from '../prisma/prisma.service.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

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
    const [expenses, invoices, names] = await Promise.all([
      this.submittedExpenses(rows),
      this.invoices(rows),
      this.namesIn(rows),
    ]);
    const items = rows.map((row): AuditItem => {
      const isPrivate =
        row.entityType === 'Expense' &&
        row.actorId !== viewer.id &&
        !expenses.has(row.entityId ?? '');
      return {
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        actor: row.actor,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        reference: expenses.get(row.entityId ?? '') ?? invoices.get(row.entityId ?? '') ?? null,
        before: isPrivate ? null : row.before,
        after: isPrivate ? null : row.after,
        names: isPrivate
          ? {}
          : Object.fromEntries(
              [...idsIn(row.before), ...idsIn(row.after)].flatMap((id) => {
                const name = names.get(id);
                return name ? [[id, name]] : [];
              }),
            ),
        ipAddress: viewer.role === 'ADMIN' ? row.ipAddress : null,
        isPrivate,
      };
    });
    return { items, total, page, pageSize };
  }

  private async namesIn(
    rows: { before: Prisma.JsonValue; after: Prisma.JsonValue }[],
  ): Promise<Map<string, string>> {
    const id = { in: rows.flatMap((row) => [...idsIn(row.before), ...idsIn(row.after)]) };
    const [users, departments] = await Promise.all([
      this.prisma.user.findMany({ where: { id }, select: { id: true, fullName: true } }),
      this.prisma.department.findMany({ where: { id }, select: { id: true, name: true } }),
    ]);
    return new Map([
      ...users.map((user) => [user.id, user.fullName] as const),
      ...departments.map((department) => [department.id, department.name] as const),
    ]);
  }

  /** Drafts are private everywhere else, so their contents must not leak out through the log. */
  private async submittedExpenses(rows: LogRow[]): Promise<Map<string, string>> {
    const expenses = await this.prisma.expense.findMany({
      where: { id: { in: entityIds(rows, 'Expense') }, status: { not: 'DRAFT' } },
      select: { id: true, number: true },
    });
    return new Map(expenses.map(({ id, number }) => [id, formatReference('EXP', number)]));
  }

  private async invoices(rows: LogRow[]): Promise<Map<string, string>> {
    const invoices = await this.prisma.invoice.findMany({
      where: { id: { in: entityIds(rows, 'Invoice') } },
      select: { id: true, number: true },
    });
    return new Map(invoices.map(({ id, number }) => [id, formatReference('INV', number)]));
  }
}

interface LogRow {
  entityType: string;
  entityId: string | null;
}

const entityIds = (rows: LogRow[], type: string) =>
  rows.flatMap((row) => (row.entityType === type && row.entityId ? [row.entityId] : []));
/** The values of fields such as "approverId" and "departmentId". */
function idsIn(details: Prisma.JsonValue): string[] {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return [];
  return Object.entries(details).flatMap(([key, value]) =>
    key.endsWith('Id') && typeof value === 'string' && UUID.test(value) ? [value] : [],
  );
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
