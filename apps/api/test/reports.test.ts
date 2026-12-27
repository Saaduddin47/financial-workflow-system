import { randomUUID } from 'node:crypto';
import {
  type AuditItem,
  companyToday,
  type Dashboard,
  type Page,
  periodStart,
  type Report,
  REPORT_PREVIEW_ROWS,
  shiftPeriod,
} from '@finance/shared';
import readExcelFile from 'read-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_PDF_ROWS } from '../src/reports/pdf.js';
import { moneyHelpers, type Team } from './money-helpers.js';
import { createCategoryIn, createDraft, type Person, signInTo, submit } from './people-helpers.js';
import { createTestApp, type TestApp } from './test-app.js';

const today = companyToday();
const month = periodStart(today, 'MONTH');

let test: TestApp;
let admin: Person;
let clerk: Person;
let reviewer: Person;
let money: ReturnType<typeof moneyHelpers>;
let team: Team;

beforeAll(async () => {
  test = await createTestApp();
  admin = await signInTo(test, { role: 'ADMIN' });
  clerk = await signInTo(test, { role: 'FINANCE' });
  reviewer = await signInTo(test, { role: 'FINANCE' });
  money = moneyHelpers(test, clerk);

  // ₹100 paid, ₹200 approved, ₹50 in review and a verified invoice of ₹300.
  team = await money.createTeam();
  await money.claim(team, '50.00');
  await money.approvedClaim(team, '200.00', { merchant: '=1+1' });
  const paid = await money.approvedClaim(team, '100.00');
  const payment = await test.prisma.payment.findFirstOrThrow({ where: { expenseId: paid.id } });
  await reviewer.call('post', `/payments/${payment.id}/authorize`);
  await clerk
    .call('post', `/payments/${payment.id}/record`)
    .send({ method: 'UPI', reference: 'UPI-778', paidOn: today });
  const invoice = await money.createInvoice(team.id, '300.00');
  await reviewer
    .call('post', `/invoices/${invoice.id}/review`)
    .send({ decision: 'VERIFY', comment: null });
});

afterAll(async () => {
  await test.app.close();
});

const path = (type: string, overrides: Record<string, string> = {}) =>
  `/reports/${type}?${new URLSearchParams({ from: month, to: today, departmentId: team.id, ...overrides }).toString()}`;

async function report(type: string, person = clerk, overrides?: Record<string, string>) {
  const response = await person.call('get', path(type, overrides));
  expect(response.status).toBe(200);
  return response.body as Report;
}

async function exported(type: string, format: string, overrides: Record<string, string> = {}) {
  const url = path(type, { format, ...overrides }).replace('?', '/export?');
  const response = await clerk
    .call('get', url)
    .buffer(true)
    .parse((stream, done) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => done(null, Buffer.concat(chunks)));
    });
  return { status: response.status, headers: response.headers, content: response.body as Buffer };
}

/** Finds a cell by its column heading. */
const cell = (result: Report, row: (string | number | null)[] | null | undefined, label: string) =>
  row?.[result.columns.findIndex((column) => column.label === label)];

describe('reports', () => {
  it('add up expenses by employee and by department', async () => {
    const employees = await report('employees');
    expect(employees.rows).toHaveLength(1);
    expect(employees.rows[0]?.slice(3)).toEqual([3, '50.00', '200.00', '100.00', '300.00']);

    const departments = await report('departments');
    expect(departments.rows).toEqual([[team.name, 3, 1, '50.00', '500.00', '100.00', '600.00']]);
    expect(departments.totals).toEqual(['Total', 3, 1, '50.00', '500.00', '100.00', '600.00']);
  });

  it('list invoices and reimbursements with their payment', async () => {
    const invoices = await report('invoices');
    expect(invoices.rows).toHaveLength(1);
    expect(cell(invoices, invoices.rows[0], 'Status')).toBe('Verified');
    expect(cell(invoices, invoices.totals, 'Amount')).toBe('300.00');

    const reimbursements = await report('reimbursements');
    expect(reimbursements.rowCount).toBe(2);
    const paid = reimbursements.rows.find((row) => row.includes('UPI-778'));
    expect(cell(reimbursements, paid, 'Method')).toBe('UPI');
    expect(cell(reimbursements, reimbursements.totals, 'Amount')).toBe('300.00');
  });

  it('show budgets whose whole period was chosen', async () => {
    await clerk.call('put', '/budgets').send({
      departmentId: team.id,
      period: 'MONTH',
      date: today,
      amount: '1000.00',
      warnAt: 80,
      repeat: false,
    });
    const next = new Date(`${shiftPeriod(today, 'MONTH', 1)}T00:00:00Z`);
    next.setUTCDate(0);
    const monthEnd = next.toISOString().slice(0, 10);
    const budgets = await report('budgets', clerk, { to: monthEnd });
    expect(budgets.rows).toHaveLength(1);
    expect(cell(budgets, budgets.rows[0], 'Left')).toBe('400.00');
    expect(cell(budgets, budgets.rows[0], 'Used')).toBe(60);
    expect(budgets.totals).toBeNull();
  });

  it('leave out other dates and refuse impossible ones', async () => {
    const before = shiftPeriod(today, 'MONTH', -2);
    const empty = await report('employees', clerk, { from: before, to: before });
    expect(empty).toMatchObject({ rows: [], totals: null, rowCount: 0 });
    const invalid: Record<string, string>[] = [
      { from: today, to: month === today ? before : month },
      { from: '2001-01-01' },
    ];
    for (const bad of invalid) {
      expect((await clerk.call('get', path('employees', bad))).status).toBe(400);
    }
    expect((await clerk.call('get', path('salaries'))).status).toBe(400);
  });

  it('show managers only their own people and departments', async () => {
    const other = await money.createTeam();
    await money.claim(other, '75.00');
    const own = new URLSearchParams({ from: month, to: today }).toString();
    for (const type of ['employees', 'departments', 'reimbursements']) {
      const response = await team.manager.call('get', `/reports/${type}?${own}`);
      const mine = response.body as Report;
      expect(mine.rowCount).toBe(type === 'reimbursements' ? 2 : 1);
      expect(JSON.stringify(mine)).not.toContain(other.name);
    }
    const foreign = path('employees', { departmentId: other.id });
    expect((await team.manager.call('get', foreign)).status).toBe(400);
    expect((await team.manager.call('get', path('invoices'))).status).toBe(403);
    expect((await team.employee.call('get', path('employees'))).status).toBe(403);
    expect((await team.employee.call('get', '/reports/dashboard')).status).toBe(403);
  });
});

describe('report exports', () => {
  it('put real numbers and dates in the spreadsheet, and never a formula', async () => {
    const { status, headers, content } = await exported('reimbursements', 'xlsx');
    expect(status).toBe(200);
    expect(headers['content-disposition']).toContain(`reimbursements-${month}-to-${today}.xlsx`);
    const [{ data: rows } = { data: [] }] = await readExcelFile(content);
    const header = rows.findIndex((row) => row[0] === 'Payment');
    const formula = rows.find((row) => row.includes('=1+1'));
    expect(header).toBeGreaterThan(0);
    expect(formula?.at(-1)).toBe(200);
    expect(formula?.[4]).toBeInstanceOf(Date);
    expect(rows.at(-1)?.at(-1)).toBe(300);
  });

  it('create a PDF and write every export to the audit log', async () => {
    const { headers, content } = await exported('departments', 'pdf');
    expect(headers['content-type']).toContain('application/pdf');
    expect(content.subarray(0, 5).toString()).toBe('%PDF-');
    const log = await test.prisma.auditLog.findFirst({
      where: { actorId: clerk.user.id, action: 'report.exported' },
      orderBy: { createdAt: 'desc' },
    });
    expect(log?.after).toMatchObject({ format: 'pdf', department: team.name, rows: 1 });
  });

  it('keep the screen short, and explain when a PDF would be too long', async () => {
    const big = await money.createTeam();
    const category = await createCategoryIn(test);
    const count = MAX_PDF_ROWS + 1;
    await test.prisma.expense.createMany({
      data: Array.from({ length: count }, () => ({
        submitterId: big.employee.user.id,
        departmentId: big.id,
        categoryId: category.id,
        merchant: 'Bulk',
        amount: '1.10',
        expenseDate: new Date(`${today}T00:00:00Z`),
        description: 'Many rows',
        status: 'APPROVED' as const,
        submittedAt: new Date(),
      })),
    });
    const expenses = await test.prisma.expense.findMany({
      where: { departmentId: big.id },
      select: { id: true, amount: true },
    });
    await test.prisma.payment.createMany({
      data: expenses.map(({ id, amount }) => ({ expenseId: id, amount })),
    });
    const only = { departmentId: big.id };
    const preview = await report('reimbursements', clerk, only);
    expect(preview.rows).toHaveLength(REPORT_PREVIEW_ROWS);
    expect(preview.rowCount).toBe(count);
    expect(preview.totals?.at(-1)).toBe((count * 1.1).toFixed(2));
    expect((await exported('reimbursements', 'pdf', only)).status).toBe(400);
    expect((await exported('reimbursements', 'xlsx', only)).status).toBe(200);
  }, 30_000);
});

describe('dashboard', () => {
  it('shows a manager twelve months of their own departments', async () => {
    const response = await team.manager.call('get', '/reports/dashboard');
    const dashboard = response.body as Dashboard;
    expect(dashboard).toMatchObject({
      thisMonth: '600.00',
      inReview: '50.00',
      approvedUnpaid: '500.00',
      departments: [{ name: team.name, amount: '600.00' }],
    });
    expect(dashboard.months).toHaveLength(12);
    expect(dashboard.months.at(-1)).toEqual({
      start: month,
      expenses: '300.00',
      invoices: '300.00',
    });
    expect(dashboard.categories[0]).toEqual({ name: 'Vendor invoices', amount: '300.00' });
  });
});

describe('audit log', () => {
  const read = async (person: Person, query: Record<string, string>) => {
    const response = await person.call(
      'get',
      `/audit-log?${new URLSearchParams(query).toString()}`,
    );
    expect(response.status).toBe(200);
    return response.body as Page<AuditItem>;
  };

  it('shows the history of a record, newest first', async () => {
    const { id } = await money.approvedClaim(team, '10.00');
    const { items } = await read(clerk, { entityType: 'Expense', entityId: id });
    expect(items.at(-1)?.action).toBe('expense.created');
    expect(items[0]?.actor?.id).toBe(clerk.user.id);
    expect(items.every((item) => /^EXP-\d{6}$/.test(item.reference ?? ''))).toBe(true);
    expect(items.every((item) => !item.isPrivate && item.ipAddress === null)).toBe(true);
    expect((await read(clerk, { entityId: id, to: '2020-01-01' })).total).toBe(0);
    expect((await read(clerk, { entityId: id, from: today, to: today })).total).toBe(items.length);
  });

  it('hides the contents of private drafts until they are submitted', async () => {
    const category = await createCategoryIn(test);
    const merchant = `Secret ${randomUUID()}`;
    const { id } = await createDraft(team.employee, category.id, { merchant });
    for (const person of [clerk, admin]) {
      const { items } = await read(person, { entityId: id });
      expect(items).toMatchObject([
        { action: 'expense.created', isPrivate: true, reference: null, after: null },
      ]);
    }
    await submit(team.employee, id);
    const { items } = await read(clerk, { entityId: id });
    expect(JSON.stringify(items)).toContain(merchant);
  });

  it('names the departments and people that an entry refers to', async () => {
    const { items } = await read(clerk, { entityType: 'Budget' });
    const [budget] = items;
    const { departmentId } = budget?.after as { departmentId: string };
    expect(budget?.names[departmentId]).toBeTruthy();
  });

  it('keeps accounts and sign-ins for administrators', async () => {
    const id = team.employee.user.id;
    expect((await read(clerk, { entityId: id })).total).toBe(0);
    const { items } = await read(admin, { entityType: 'User', entityId: id });
    expect(items.map((item) => item.action)).toContain('auth.login');
    expect(JSON.stringify(items)).not.toContain('argon2');
    for (const person of [team.manager, team.employee]) {
      expect((await person.call('get', '/audit-log')).status).toBe(403);
    }
  });
});
