import {
  EXPENSE_PAYMENT_LABELS,
  formatPeriod,
  INVOICE_STAGE_LABELS,
  invoiceStage,
  PAYMENT_METHOD_LABELS,
  type ReportCell,
  type ReportColumn,
  type ReportType,
} from '@finance/shared';
import { NO_SPENDING, percentOf, spendingByDepartment, usedOf } from '../budgets/spending.js';
import { formatReference, toDateText } from '../common/reference.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/** Longer reports are refused, so one request cannot use up the server's memory. */
export const MAX_REPORT_ROWS = 10_000;

export interface ReportScope {
  /** Midnight UTC, the way date columns are stored. */
  start: Date;
  /** Exclusive. */
  end: Date;
  departmentIds: string[];
  /** Null means every employee, including those without a department. */
  employeeIds: string[] | null;
  /** True when one department was chosen, which leaves out people without one. */
  oneDepartment: boolean;
}

interface ReportDefinition {
  title: string;
  description: string;
  columns: ReportColumn[];
  /** The first cell of the last row, or null when a sum would mean nothing. */
  totalLabel: string | null;
  load: (db: PrismaService, scope: ReportScope) => Promise<ReportCell[][]>;
}

const text = (label: string): ReportColumn => ({ label, type: 'text' });
const number = (label: string): ReportColumn => ({ label, type: 'number' });
const money = (label: string): ReportColumn => ({ label, type: 'money' });
const date = (label: string): ReportColumn => ({ label, type: 'date' });
const percent = (label: string): ReportColumn => ({ label, type: 'percent' });

const fixed = (value: Prisma.Decimal) => value.toFixed(2);

const amounts = (rows: Prisma.Sql) => Prisma.sql`
  COALESCE(SUM("amount") FILTER (WHERE "stage" = 'REVIEW'), 0) AS "inReview",
  COALESCE(SUM("amount") FILTER (WHERE "stage" = 'APPROVED'), 0) AS "approved",
  COALESCE(SUM("amount") FILTER (WHERE "stage" = 'PAID'), 0) AS "paid",
  COALESCE(SUM("amount") FILTER (WHERE "stage" <> 'REVIEW'), 0) AS "used"
  FROM ${rows}`;

interface Amounts {
  inReview: Prisma.Decimal;
  approved: Prisma.Decimal;
  paid: Prisma.Decimal;
  used: Prisma.Decimal;
}

const amountColumns = [
  money('In review'),
  money('Approved, not paid'),
  money('Paid'),
  money('Total approved'),
];
const amountCells = ({ inReview, approved, paid, used }: Amounts) =>
  [inReview, approved, paid, used].map(fixed);

export const REPORTS: Record<ReportType, ReportDefinition> = {
  employees: {
    title: 'Expenses by employee',
    description: 'By the date of each expense. The department is the one at the time.',
    columns: [
      text('Code'),
      text('Employee'),
      text('Department'),
      number('Expenses'),
      ...amountColumns,
    ],
    totalLabel: 'Total',
    load: async (db, { start, end, departmentIds, employeeIds, oneDepartment }) => {
      const rows = await db.$queryRaw<
        (Amounts & { code: string; name: string; department: string | null; count: number })[]
      >`
        SELECT "code", "name", "department", COUNT(*)::int AS "count", ${amounts(Prisma.sql`(
          SELECT u."id" AS "userId", u."employeeCode" AS "code", u."fullName" AS "name",
            d."name" AS "department", e."amount",
            CASE WHEN e."status" <> 'APPROVED' THEN 'REVIEW'
              WHEN p."status" = 'PAID' THEN 'PAID' ELSE 'APPROVED' END AS "stage"
          FROM "Expense" e
          JOIN "User" u ON u."id" = e."submitterId"
          LEFT JOIN "Department" d ON d."id" = e."departmentId"
          LEFT JOIN "Payment" p ON p."expenseId" = e."id"
          WHERE e."status" IN ('SUBMITTED', 'INFO_REQUESTED', 'APPROVED')
            AND e."expenseDate" >= ${start}::date AND e."expenseDate" < ${end}::date
            ${employeeIds ? Prisma.sql`AND e."submitterId" = ANY(${employeeIds}::uuid[])` : Prisma.empty}
            ${oneDepartment ? Prisma.sql`AND e."departmentId" = ANY(${departmentIds}::uuid[])` : Prisma.empty}
        ) AS claims`)}
        GROUP BY "userId", "code", "name", "department"
        ORDER BY "used" DESC, "name"
        LIMIT ${MAX_REPORT_ROWS + 1}`;
      return rows.map((row) => [
        row.code,
        row.name,
        row.department,
        row.count,
        ...amountCells(row),
      ]);
    },
  },

  departments: {
    title: 'Spending by department',
    description: 'By the date of each expense or invoice. Invoices paid by an employee count once.',
    columns: [text('Department'), number('Expenses'), number('Invoices'), ...amountColumns],
    totalLabel: 'Total',
    load: async (db, { start, end, departmentIds }) => {
      const rows = await db.$queryRaw<
        (Amounts & { name: string; expenses: number; invoices: number })[]
      >`
        SELECT "name", COUNT(*) FILTER (WHERE "kind" = 'EXPENSE')::int AS "expenses",
          COUNT(*) FILTER (WHERE "kind" = 'INVOICE')::int AS "invoices", ${amounts(Prisma.sql`(
            SELECT d."id" AS "departmentId", d."name", s."kind", s."amount", s."stage"
            FROM "DepartmentSpending" s JOIN "Department" d ON d."id" = s."departmentId"
            WHERE s."departmentId" = ANY(${departmentIds}::uuid[])
              AND s."spentOn" >= ${start}::date AND s."spentOn" < ${end}::date
          ) AS spending`)}
        GROUP BY "departmentId", "name"
        ORDER BY "used" DESC, "name"`;
      return rows.map((row) => [row.name, row.expenses, row.invoices, ...amountCells(row)]);
    },
  },

  invoices: {
    title: 'Vendor invoices',
    description: 'By invoice date. Rejected invoices are left out.',
    columns: [
      text('Reference'),
      text('Vendor'),
      text('Invoice number'),
      text('Department'),
      date('Invoice date'),
      date('Due'),
      text('Status'),
      date('Paid on'),
      money('Amount'),
    ],
    totalLabel: 'Total',
    load: async (db, { start, end, departmentIds }) => {
      const rows = await db.invoice.findMany({
        where: {
          departmentId: { in: departmentIds },
          invoiceDate: { gte: start, lt: end },
          status: { not: 'REJECTED' },
        },
        select: {
          number: true,
          invoiceNumber: true,
          invoiceDate: true,
          dueDate: true,
          amount: true,
          status: true,
          vendor: { select: { name: true } },
          department: { select: { name: true } },
          payment: { select: { status: true, paidOn: true } },
        },
        orderBy: [{ invoiceDate: 'asc' }, { number: 'asc' }],
        take: MAX_REPORT_ROWS + 1,
      });
      return rows.map((row) => [
        formatReference('INV', row.number),
        row.vendor.name,
        row.invoiceNumber,
        row.department.name,
        toDateText(row.invoiceDate),
        toDateText(row.dueDate),
        INVOICE_STAGE_LABELS[
          invoiceStage({ status: row.status, paymentStatus: row.payment?.status ?? null })
        ],
        row.payment?.paidOn ? toDateText(row.payment.paidOn) : null,
        fixed(row.amount),
      ]);
    },
  },

  reimbursements: {
    title: 'Reimbursements',
    description: 'By the date of each expense. Only approved expenses are paid back.',
    columns: [
      text('Payment'),
      text('Employee'),
      text('Expense'),
      text('Paid to'),
      date('Expense date'),
      text('Status'),
      date('Paid on'),
      text('Method'),
      text('Transaction reference'),
      money('Amount'),
    ],
    totalLabel: 'Total',
    load: async (db, { start, end, departmentIds, employeeIds, oneDepartment }) => {
      const rows = await db.payment.findMany({
        where: {
          expense: {
            expenseDate: { gte: start, lt: end },
            submitterId: employeeIds ? { in: employeeIds } : undefined,
            departmentId: oneDepartment ? { in: departmentIds } : undefined,
          },
        },
        select: {
          number: true,
          status: true,
          paidOn: true,
          method: true,
          reference: true,
          amount: true,
          expense: {
            select: {
              number: true,
              merchant: true,
              expenseDate: true,
              submitter: { select: { fullName: true } },
            },
          },
        },
        orderBy: [{ expense: { expenseDate: 'asc' } }, { number: 'asc' }],
        take: MAX_REPORT_ROWS + 1,
      });
      return rows.map(({ expense, ...row }) => [
        formatReference('PAY', row.number),
        expense?.submitter.fullName ?? null,
        expense ? formatReference('EXP', expense.number) : null,
        expense?.merchant ?? null,
        expense ? toDateText(expense.expenseDate) : null,
        EXPENSE_PAYMENT_LABELS[row.status],
        row.paidOn ? toDateText(row.paidOn) : null,
        row.method ? PAYMENT_METHOD_LABELS[row.method] : null,
        row.reference,
        fixed(row.amount),
      ]);
    },
  },

  budgets: {
    title: 'Budget use',
    description: 'Budgets whose whole period lies between these dates.',
    columns: [
      text('Department'),
      text('Period'),
      money('Budget'),
      money('Approved, not paid'),
      money('Paid'),
      money('Left'),
      percent('Used'),
    ],
    // A month is also part of its quarter and year, so a sum would count it three times.
    totalLabel: null,
    load: async (db, { start, end, departmentIds }) => {
      const budgets = await db.budget.findMany({
        where: {
          departmentId: { in: departmentIds },
          startsOn: { gte: start },
          endsOn: { lte: end },
        },
        include: { department: { select: { name: true } } },
        orderBy: [{ department: { name: 'asc' } }, { period: 'asc' }, { startsOn: 'asc' }],
        take: MAX_REPORT_ROWS + 1,
      });
      // One query for each distinct period, not for each budget.
      const spending = new Map<string, Awaited<ReturnType<typeof spendingByDepartment>>>();
      const rows: ReportCell[][] = [];
      for (const budget of budgets) {
        const key = `${budget.period} ${toDateText(budget.startsOn)}`;
        let totals = spending.get(key);
        if (!totals) {
          const range = { start: budget.startsOn, end: budget.endsOn };
          totals = await spendingByDepartment(db, range, departmentIds);
          spending.set(key, totals);
        }
        const own = totals.get(budget.departmentId) ?? NO_SPENDING;
        const used = usedOf(own);
        rows.push([
          budget.department.name,
          formatPeriod(toDateText(budget.startsOn), budget.period),
          fixed(budget.amount),
          fixed(own.approved),
          fixed(own.paid),
          fixed(budget.amount.sub(used)),
          percentOf(used, budget.amount),
        ]);
      }
      return rows;
    },
  },
};

/** Adds up the counts and amounts, and leaves every other column empty. */
export function addTotals(
  { columns, totalLabel }: Pick<ReportDefinition, 'columns' | 'totalLabel'>,
  rows: ReportCell[][],
): ReportCell[] | null {
  if (totalLabel === null || rows.length === 0) return null;
  return columns.map(({ type }, index) => {
    if (index === 0) return totalLabel;
    if (type !== 'money' && type !== 'number') return null;
    const sum = rows.reduce((total, row) => total.add(row[index] ?? 0), new Prisma.Decimal(0));
    return type === 'money' ? sum.toFixed(2) : sum.toNumber();
  });
}
