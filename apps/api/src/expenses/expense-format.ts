import type { ExpenseListItem } from '@finance/shared';
import type { Prisma } from '../generated/prisma/client.js';

export const listSelect = {
  id: true,
  number: true,
  merchant: true,
  amount: true,
  expenseDate: true,
  status: true,
  submittedAt: true,
  category: { select: { id: true, name: true } },
  submitter: { select: { id: true, fullName: true } },
} satisfies Prisma.ExpenseSelect;

type ListRow = Prisma.ExpenseGetPayload<{ select: typeof listSelect }>;

export function toListFields(row: ListRow): Omit<ExpenseListItem, 'documentCount' | 'flagCount'> {
  return {
    id: row.id,
    number: formatNumber(row.number),
    merchant: row.merchant,
    amount: row.amount.toFixed(2),
    expenseDate: toDateText(row.expenseDate),
    status: row.status,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    category: row.category,
    submitter: row.submitter,
  };
}

export function formatNumber(number: number): string {
  return `EXP-${String(number).padStart(6, '0')}`;
}

export function toDateText(date: Date): string {
  return date.toISOString().slice(0, 10);
}
