import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type Budget,
  type BudgetInput,
  type BudgetOverview,
  type BudgetQuery,
  type DepartmentBudget,
  type DepartmentSummary,
  formatPeriod,
  periodRange,
  type SessionUser,
  shiftPeriod,
} from '@finance/shared';
import { AuditService } from '../audit/audit.service.js';
import { fromDateText, toDateText } from '../common/reference.js';
import { type Budget as BudgetRow, Prisma } from '../generated/prisma/client.js';
import { teamIds } from '../people/employees.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BudgetTracker, lockDepartment } from './budget-tracker.js';
import {
  addSpending,
  budgetState,
  type DateRange,
  NO_SPENDING,
  percentOf,
  spendingByDepartment,
  type SpendingTotals,
  toSpending,
  usedOf,
} from './spending.js';

const departmentSelect = { id: true, name: true, isActive: true } satisfies Prisma.DepartmentSelect;

@Injectable()
export class BudgetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tracker: BudgetTracker,
  ) {}

  async overview({ period, date }: BudgetQuery, viewer: SessionUser): Promise<BudgetOverview> {
    const range = periodRange(fromDateText(date), period);
    const departments = await this.prisma.department.findMany({
      where: await this.visibleTo(viewer),
      select: { ...departmentSelect, budgets: { where: { period, startsOn: range.start } } },
      orderBy: { name: 'asc' },
    });
    const spending = await spendingByDepartment(
      this.prisma,
      range,
      departments.map((department) => department.id),
    );

    let budgeted = new Prisma.Decimal(0);
    let total = NO_SPENDING;
    let withoutBudget = new Prisma.Decimal(0);
    const items: DepartmentBudget[] = [];
    for (const { budgets, ...department } of departments) {
      const totals = spending.get(department.id) ?? NO_SPENDING;
      const budget = budgets[0];
      if (budget) {
        budgeted = budgeted.add(budget.amount);
        total = addSpending(total, totals);
      } else {
        withoutBudget = withoutBudget.add(usedOf(totals));
      }
      // Closed departments stay visible in the periods they were part of.
      if (department.isActive || budget || spending.has(department.id)) {
        items.push({
          department,
          budget: budget ? toBudget(budget, totals) : null,
          spending: toSpending(totals),
        });
      }
    }
    return {
      period,
      start: toDateText(range.start),
      total: {
        ...toSpending(total),
        amount: budgeted.toFixed(2),
        percentUsed: percentOf(usedOf(total), budgeted),
      },
      withoutBudget: withoutBudget.toFixed(2),
      departments: items,
    };
  }

  async department(
    id: string,
    { period, date }: BudgetQuery,
    viewer: SessionUser,
  ): Promise<DepartmentSummary> {
    const range = periodRange(fromDateText(date), period);
    const row = await this.prisma.department.findFirst({
      where: { AND: [{ id }, await this.visibleTo(viewer)] },
      select: { ...departmentSelect, budgets: { where: { period, startsOn: range.start } } },
    });
    if (!row) throw new NotFoundException('Department not found');
    const { budgets, ...department } = row;
    const [spending, byCategory, months] = await Promise.all([
      spendingByDepartment(this.prisma, range, [id]),
      this.byCategory(id, range),
      this.months(id, periodRange(range.start, 'YEAR')),
    ]);
    const totals = spending.get(id) ?? NO_SPENDING;
    return {
      period,
      start: toDateText(range.start),
      department,
      budget: budgets[0] ? toBudget(budgets[0], totals) : null,
      spending: toSpending(totals),
      byCategory,
      months,
    };
  }

  /** Creates the budget for a period or changes it. Returns how many periods were set. */
  async set(input: BudgetInput, actor: SessionUser): Promise<{ periods: number }> {
    const { departmentId, period, amount, warnAt } = input;
    const { start } = periodRange(fromDateText(input.date), period);
    return this.prisma.$transaction(async (tx) => {
      await lockDepartment(tx, departmentId);
      const open = await tx.department.count({ where: { id: departmentId, isActive: true } });
      if (open === 0) throw new BadRequestException('Choose an open department');

      const starts = [start];
      if (input.repeat) {
        const { end } = periodRange(start, 'YEAR');
        for (let by = 1; ; by += 1) {
          const next = fromDateText(shiftPeriod(input.date, period, by));
          if (next >= end) break;
          starts.push(next);
        }
      }
      const existing = await tx.budget.findMany({
        where: { departmentId, period, startsOn: { in: starts } },
      });
      let periods = 0;
      for (const startsOn of starts) {
        const before = existing.find((row) => row.startsOn.getTime() === startsOn.getTime());
        // Later periods that already have a budget were decided on purpose.
        if (before && startsOn !== start) continue;
        const after = await tx.budget.upsert({
          where: { departmentId_period_startsOn: { departmentId, period, startsOn } },
          create: {
            departmentId,
            period,
            startsOn,
            endsOn: periodRange(startsOn, period).end,
            amount,
            warnAt,
          },
          update: { amount, warnAt },
        });
        await this.audit.record(tx, {
          actorId: actor.id,
          action: before ? 'budget.updated' : 'budget.created',
          entityType: 'Budget',
          entityId: after.id,
          before: before && snapshot(before),
          after: snapshot(after),
        });
        await this.tracker.update(tx, departmentId, startsOn);
        periods += 1;
      }
      return { periods };
    });
  }

  async remove(id: string, actor: SessionUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const known = await tx.budget.findUnique({ where: { id } });
      if (!known) throw new NotFoundException('Budget not found');
      await lockDepartment(tx, known.departmentId);
      // Read again under the lock, because it may have been changed or removed a moment ago.
      const budget = await tx.budget.findUnique({ where: { id } });
      if (!budget) throw new NotFoundException('Budget not found');
      await tx.budget.delete({ where: { id } });
      await this.audit.record(tx, {
        actorId: actor.id,
        action: 'budget.removed',
        entityType: 'Budget',
        entityId: id,
        before: snapshot(budget),
      });
    });
  }

  /** Managers see their own department and those their people work in. */
  private async visibleTo(viewer: SessionUser): Promise<Prisma.DepartmentWhereInput> {
    if (viewer.role !== 'MANAGER') return {};
    const team = await teamIds(this.prisma, viewer.id);
    return { members: { some: { id: { in: [viewer.id, ...team] } } } };
  }

  private async byCategory(
    departmentId: string,
    { start, end }: DateRange,
  ): Promise<DepartmentSummary['byCategory']> {
    const rows = await this.prisma.$queryRaw<{ name: string | null; amount: Prisma.Decimal }[]>`
      SELECT c."name", SUM(s."amount") AS "amount"
      FROM "DepartmentSpending" s LEFT JOIN "ExpenseCategory" c ON c."id" = s."categoryId"
      WHERE s."departmentId" = ${departmentId}::uuid AND s."stage" <> 'REVIEW'
        AND s."spentOn" >= ${start}::date AND s."spentOn" < ${end}::date
      GROUP BY c."name"
      ORDER BY "amount" DESC`;
    return rows.map(({ name, amount }) => ({
      name: name ?? 'Vendor invoices',
      amount: amount.toFixed(2),
    }));
  }

  private async months(
    departmentId: string,
    year: DateRange,
  ): Promise<DepartmentSummary['months']> {
    const [spent, budgets] = await Promise.all([
      this.prisma.$queryRaw<{ month: number; amount: Prisma.Decimal }[]>`
        SELECT EXTRACT(MONTH FROM "spentOn")::int AS "month", SUM("amount") AS "amount"
        FROM "DepartmentSpending"
        WHERE "departmentId" = ${departmentId}::uuid AND "stage" <> 'REVIEW'
          AND "spentOn" >= ${year.start}::date AND "spentOn" < ${year.end}::date
        GROUP BY 1`,
      this.prisma.budget.findMany({
        where: { departmentId, period: 'MONTH', startsOn: { gte: year.start, lt: year.end } },
      }),
    ]);
    return Array.from({ length: 12 }, (_, index) => {
      const budget = budgets.find((row) => row.startsOn.getUTCMonth() === index);
      const amount = spent.find((row) => row.month === index + 1)?.amount;
      return {
        start: shiftPeriod(toDateText(year.start), 'MONTH', index),
        spent: (amount ?? new Prisma.Decimal(0)).toFixed(2),
        budget: budget?.amount.toFixed(2) ?? null,
      };
    });
  }
}

function toBudget(row: BudgetRow, totals: SpendingTotals): Budget {
  const used = usedOf(totals);
  return {
    id: row.id,
    amount: row.amount.toFixed(2),
    warnAt: row.warnAt,
    percentUsed: percentOf(used, row.amount),
    state: budgetState(used, row),
  };
}

function snapshot(row: BudgetRow): Prisma.InputJsonObject {
  return {
    departmentId: row.departmentId,
    period: formatPeriod(toDateText(row.startsOn), row.period),
    amount: row.amount.toFixed(2),
    warnAt: row.warnAt,
  };
}
