import type { BudgetState, Spending } from '@finance/shared';
import { Prisma } from '../generated/prisma/client.js';
import type { DbClient } from '../prisma/prisma.service.js';

export interface SpendingTotals {
  paid: Prisma.Decimal;
  approved: Prisma.Decimal;
  inReview: Prisma.Decimal;
}

export interface DateRange {
  start: Date;
  /** Exclusive. */
  end: Date;
}

export const NO_SPENDING: SpendingTotals = {
  paid: new Prisma.Decimal(0),
  approved: new Prisma.Decimal(0),
  inReview: new Prisma.Decimal(0),
};

export const addSpending = (a: SpendingTotals, b: SpendingTotals): SpendingTotals => ({
  paid: a.paid.add(b.paid),
  approved: a.approved.add(b.approved),
  inReview: a.inReview.add(b.inReview),
});

/** Only money that is approved or paid counts towards a budget. */
export const usedOf = ({ paid, approved }: SpendingTotals) => paid.add(approved);

export const toSpending = ({ paid, approved, inReview }: SpendingTotals): Spending => ({
  paid: paid.toFixed(2),
  approved: approved.toFixed(2),
  inReview: inReview.toFixed(2),
});

/** Rounded down, so 79.9% is never shown as having reached 80%. */
export const percentOf = (used: Prisma.Decimal, amount: Prisma.Decimal) =>
  amount.isZero() ? 0 : used.mul(100).div(amount).floor().toNumber();

export function budgetState(
  used: Prisma.Decimal,
  budget: { amount: Prisma.Decimal; warnAt: number },
): BudgetState {
  if (used.gte(budget.amount)) return 'FULL';
  return used.mul(100).gte(budget.amount.mul(budget.warnAt)) ? 'WARNING' : 'OK';
}

/** Always added up from the expenses and invoices themselves, so it cannot drift from them. */
export async function spendingByDepartment(
  db: DbClient,
  { start, end }: DateRange,
  departmentIds: string[],
): Promise<Map<string, SpendingTotals>> {
  const rows = await db.$queryRaw<(SpendingTotals & { departmentId: string })[]>`
    SELECT
      "departmentId",
      COALESCE(SUM("amount") FILTER (WHERE "stage" = 'PAID'), 0) AS "paid",
      COALESCE(SUM("amount") FILTER (WHERE "stage" = 'APPROVED'), 0) AS "approved",
      COALESCE(SUM("amount") FILTER (WHERE "stage" = 'REVIEW'), 0) AS "inReview"
    FROM "DepartmentSpending"
    WHERE "departmentId" = ANY(${departmentIds}::uuid[])
      AND "spentOn" >= ${start}::date AND "spentOn" < ${end}::date
    GROUP BY "departmentId"`;
  return new Map(rows.map(({ departmentId, ...totals }) => [departmentId, totals]));
}
