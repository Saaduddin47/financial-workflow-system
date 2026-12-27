import { Injectable } from '@nestjs/common';
import {
  BUDGET_STATES,
  type BudgetImpact,
  type BudgetState,
  formatMoney,
  formatPeriod,
} from '@finance/shared';
import { toDateText } from '../common/reference.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { DbClient } from '../prisma/prisma.service.js';
import { budgetState, NO_SPENDING, percentOf, spendingByDepartment, usedOf } from './spending.js';

const budgetInclude = {
  department: { select: { name: true } },
} satisfies Prisma.BudgetInclude;

type BudgetRow = Prisma.BudgetGetPayload<{ include: typeof budgetInclude }>;

const severity = (state: BudgetState) => BUDGET_STATES.indexOf(state);

/** Watches how much of each budget is used and tells people when a threshold is reached. */
@Injectable()
export class BudgetTracker {
  constructor(private readonly notifications: NotificationsService) {}

  /**
   * Call after spending on a date was approved or taken back, inside the same transaction. The
   * department stays locked until that transaction ends. Two approvals at the same moment
   * therefore see each other, and a threshold is announced once.
   */
  async update(tx: DbClient, departmentId: string, date: Date): Promise<void> {
    await lockDepartment(tx, departmentId);
    const budgets = await tx.budget.findMany({
      where: covering(departmentId, date),
      include: budgetInclude,
      orderBy: { startsOn: 'asc' },
    });
    for (const budget of budgets) await this.check(tx, budget);
  }

  /** Shown to reviewers before they decide. */
  async impact(
    db: DbClient,
    departmentId: string | null,
    date: Date,
    amount: Prisma.Decimal,
  ): Promise<BudgetImpact[]> {
    if (!departmentId) return [];
    const budgets = await db.budget.findMany({ where: covering(departmentId, date) });
    // Shortest first: the month, then the quarter, then the year.
    const order = { MONTH: 0, QUARTER: 1, YEAR: 2 };
    budgets.sort((a, b) => order[a.period] - order[b.period]);
    const impacts: BudgetImpact[] = [];
    for (const budget of budgets) {
      const before = await usedIn(db, budget);
      const after = before.add(amount);
      impacts.push({
        period: budget.period,
        start: toDateText(budget.startsOn),
        amount: budget.amount.toFixed(2),
        percentBefore: percentOf(before, budget.amount),
        percentAfter: percentOf(after, budget.amount),
        stateAfter: budgetState(after, budget),
      });
    }
    return impacts;
  }

  private async check(tx: DbClient, budget: BudgetRow): Promise<void> {
    const used = await usedIn(tx, budget);
    const state = budgetState(used, budget);
    if (state === budget.announced) return;
    // Also lowered when spending is taken back, so reaching the threshold again is announced.
    await tx.budget.update({ where: { id: budget.id }, data: { announced: state } });
    if (severity(state) < severity(budget.announced)) return;

    const recipients = await tx.user.findMany({
      where: {
        isActive: true,
        OR: [{ role: 'FINANCE' }, { role: 'MANAGER', departmentId: budget.departmentId }],
      },
      select: { id: true },
    });
    const start = toDateText(budget.startsOn);
    const { name } = budget.department;
    const period = formatPeriod(start, budget.period);
    let title = `${name} has used ${percentOf(used, budget.amount)}% of its budget for ${period}`;
    if (used.gt(budget.amount)) title = `${name} is over its budget for ${period}`;
    else if (state === 'FULL') title = `${name} has used all of its budget for ${period}`;
    await this.notifications.send(
      tx,
      recipients.map((user) => user.id),
      {
        type: 'BUDGET_ALERT',
        title,
        body: `${formatMoney(used.toFixed(2))} of ${formatMoney(budget.amount.toFixed(2))} is approved or paid.`,
        link: `/budgets/${budget.departmentId}?period=${budget.period}&date=${start}`,
      },
    );
  }
}

/** Taken by everything that can change how much of a budget is used. */
export async function lockDepartment(tx: DbClient, id: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Department" WHERE "id" = ${id}::uuid FOR NO KEY UPDATE`;
}

const covering = (departmentId: string, date: Date) =>
  ({
    departmentId,
    startsOn: { lte: date },
    endsOn: { gt: date },
  }) satisfies Prisma.BudgetWhereInput;

async function usedIn(
  db: DbClient,
  { departmentId, startsOn, endsOn }: { departmentId: string; startsOn: Date; endsOn: Date },
): Promise<Prisma.Decimal> {
  const totals = await spendingByDepartment(db, { start: startsOn, end: endsOn }, [departmentId]);
  return usedOf(totals.get(departmentId) ?? NO_SPENDING);
}
