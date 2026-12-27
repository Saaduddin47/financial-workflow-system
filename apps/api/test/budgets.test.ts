import { randomUUID } from 'node:crypto';
import {
  type BudgetOverview,
  companyToday,
  type DepartmentSummary,
  type InvoiceDetail,
  type NotificationList,
  periodStart,
  shiftPeriod,
  type Vendor,
} from '@finance/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCategoryIn,
  createDraft,
  decide,
  decideStep,
  open,
  type Person,
  signInTo,
  submit,
} from './people-helpers.js';
import { createTestApp, type TestApp } from './test-app.js';

const today = companyToday();

let test: TestApp;
let admin: Person;
let clerk: Person;
let reviewer: Person;

beforeAll(async () => {
  test = await createTestApp();
  admin = await signInTo(test, { role: 'ADMIN' });
  clerk = await signInTo(test, { role: 'FINANCE' });
  reviewer = await signInTo(test, { role: 'FINANCE' });
});

afterAll(async () => {
  await test.app.close();
});

/** A department of its own for each test, with a manager and one employee. */
async function createTeam() {
  const key = randomUUID();
  const { id } = await test.prisma.department.create({
    data: { name: `Team ${key}`, code: key.slice(0, 18).toUpperCase() },
  });
  const director = await signInTo(test, { role: 'MANAGER' });
  const manager = await signInTo(test, { role: 'MANAGER', managerId: director.user.id });
  const employee = await signInTo(test, { managerId: manager.user.id });
  await test.prisma.user.updateMany({
    where: { id: { in: [manager.user.id, employee.user.id] } },
    data: { departmentId: id },
  });
  return { id, director, manager, employee };
}

type Team = Awaited<ReturnType<typeof createTeam>>;

const budgetInput = (departmentId: string, overrides: Record<string, unknown> = {}) => ({
  departmentId,
  period: 'MONTH',
  date: today,
  amount: '1000.00',
  warnAt: 80,
  repeat: false,
  ...overrides,
});

async function setBudget(departmentId: string, overrides: Record<string, unknown> = {}) {
  const response = await clerk.call('put', '/budgets').send(budgetInput(departmentId, overrides));
  expect(response.status).toBe(200);
  return (response.body as { periods: number }).periods;
}

async function claim(team: Team, amount: string) {
  const category = await createCategoryIn(test);
  const { id } = await createDraft(team.employee, category.id, { amount });
  expect((await submit(team.employee, id)).status).toBe(200);
  return { id, category };
}

async function approvedClaim(team: Team, amount: string) {
  const created = await claim(team, amount);
  await decide(team.manager, created.id);
  await decide(clerk, created.id);
  return created;
}

async function createInvoice(departmentId: string, amount: string): Promise<InvoiceDetail> {
  const vendor = await clerk.call('post', '/vendors').send({
    name: `Vendor ${randomUUID()}`,
    taxId: null,
    email: null,
    phone: null,
    isActive: true,
  });
  const created = await clerk.call('post', '/invoices').send({
    vendorId: (vendor.body as Vendor).id,
    departmentId,
    invoiceNumber: randomUUID(),
    amount,
    invoiceDate: today,
    dueDate: today,
    description: 'Hosting',
  });
  expect(created.status).toBe(201);
  const attached = await clerk
    .call('post', `/invoices/${(created.body as InvoiceDetail).id}/document`)
    .attach('file', Buffer.from(`%PDF-1.4 ${randomUUID()}`), {
      filename: 'invoice.pdf',
      contentType: 'application/pdf',
    });
  expect(attached.status).toBe(201);
  return attached.body as InvoiceDetail;
}

const act = async (path: string, input?: Record<string, unknown>) => {
  const response = await reviewer.call('post', path).send(input);
  expect(response.status).toBeLessThan(300);
};

async function summary(
  id: string,
  person = clerk,
  period = 'MONTH',
  date = today,
): Promise<DepartmentSummary> {
  const response = await person.call(
    'get',
    `/budgets/departments/${id}?period=${period}&date=${date}`,
  );
  expect(response.status).toBe(200);
  return response.body as DepartmentSummary;
}

async function alerts(person: Person): Promise<string[]> {
  const { items } = (await person.call('get', '/notifications')).body as NotificationList;
  return items.filter((item) => item.type === 'BUDGET_ALERT').map((item) => item.title);
}

describe('budget usage', () => {
  it('separates money in review, approved and paid', async () => {
    const team = await createTeam();
    await setBudget(team.id);
    await claim(team, '50.00');
    await approvedClaim(team, '200.00');
    const paid = await approvedClaim(team, '100.00');
    const payment = await test.prisma.payment.findFirstOrThrow({ where: { expenseId: paid.id } });
    await act(`/payments/${payment.id}/authorize`);
    const recorded = await clerk.call('post', `/payments/${payment.id}/record`).send({
      method: 'BANK_TRANSFER',
      reference: `UTR-${randomUUID()}`,
      paidOn: today,
    });
    expect(recorded.status).toBeLessThan(300);

    const result = await summary(team.id);
    expect(result.spending).toEqual({ paid: '100.00', approved: '200.00', inReview: '50.00' });
    expect(result.budget).toMatchObject({ percentUsed: 30, state: 'OK' });
    expect(result.byCategory.map((row) => row.amount)).toEqual(['200.00', '100.00']);
    const month = result.months.find((row) => row.start === periodStart(today, 'MONTH'));
    expect(month).toMatchObject({ spent: '300.00', budget: '1000.00' });
  });

  it('counts a verified invoice, but not one that an expense already covers', async () => {
    const team = await createTeam();
    await setBudget(team.id);
    const verified = await createInvoice(team.id, '300.00');
    expect((await summary(team.id)).spending.inReview).toBe('300.00');
    await act(`/invoices/${verified.id}/review`, { decision: 'VERIFY', comment: null });

    const expense = await approvedClaim(team, '120.00');
    const matched = await createInvoice(team.id, '120.00');
    await test.prisma.invoice.update({
      where: { id: matched.id },
      data: { status: 'MATCHED', expenseId: expense.id },
    });

    const result = await summary(team.id);
    expect(result.spending).toEqual({ paid: '0.00', approved: '420.00', inReview: '0.00' });
    expect(result.byCategory[0]).toEqual({ name: 'Vendor invoices', amount: '300.00' });
  });

  it('counts spending only in the period it belongs to', async () => {
    const team = await createTeam();
    await approvedClaim(team, '100.00');
    const next = shiftPeriod(today, 'MONTH', 1);
    expect((await summary(team.id, clerk, 'MONTH', next)).spending.approved).toBe('0.00');
    for (const period of ['MONTH', 'QUARTER', 'YEAR']) {
      const result = await summary(team.id, clerk, period);
      expect(result.spending.approved).toBe('100.00');
      expect(result.budget).toBeNull();
    }
  });
});

describe('budget alerts', () => {
  it('are sent once at the warning level and once when everything is used', async () => {
    const team = await createTeam();
    const outsider = await signInTo(test, { role: 'MANAGER' });
    await setBudget(team.id);
    await approvedClaim(team, '790.00');
    expect(await alerts(team.manager)).toEqual([]);

    await approvedClaim(team, '10.00');
    await approvedClaim(team, '50.00');
    expect(await alerts(team.manager)).toEqual([expect.stringContaining('has used 80% of')]);

    await approvedClaim(team, '200.00');
    await approvedClaim(team, '10.00');
    expect(await alerts(team.manager)).toEqual([
      expect.stringContaining('is over its budget'),
      expect.stringContaining('has used 80% of'),
    ]);
    expect(await alerts(reviewer)).toContainEqual(expect.stringContaining('is over its budget'));
    expect(await alerts(team.employee)).toEqual([]);
    expect(await alerts(outsider)).toEqual([]);
  });

  it('are sent once when two approvals together reach the threshold', async () => {
    const team = await createTeam();
    await setBudget(team.id);
    const claims = await Promise.all(['450.00', '450.00'].map((amount) => claim(team, amount)));
    const steps: string[] = [];
    for (const { id } of claims) {
      await decide(team.manager, id);
      steps.push((await open(clerk, id)).decisionStepId ?? '');
    }
    const results = await Promise.all(
      steps.map((step) => decideStep(clerk, step, 'APPROVE', null)),
    );
    expect(results.map((result) => result.status)).toEqual([204, 204]);
    expect(await alerts(team.manager)).toEqual([expect.stringContaining('has used 90% of')]);
  });

  it('are sent again after spending was taken back', async () => {
    const team = await createTeam();
    await setBudget(team.id);
    const invoice = await createInvoice(team.id, '900.00');
    const verify = { decision: 'VERIFY', comment: null };
    await act(`/invoices/${invoice.id}/review`, verify);
    await act(`/invoices/${invoice.id}/reopen`, { comment: 'Wrong amount' });
    expect((await summary(team.id)).budget?.percentUsed).toBe(0);
    await act(`/invoices/${invoice.id}/review`, verify);
    expect(await alerts(team.manager)).toHaveLength(2);
  });

  it('follow a changed budget', async () => {
    const team = await createTeam();
    await approvedClaim(team, '100.00');
    await setBudget(team.id);
    expect(await alerts(team.manager)).toEqual([]);
    await setBudget(team.id, { amount: '100.00' });
    expect(await alerts(team.manager)).toEqual([expect.stringContaining('has used all of')]);
  });
});

describe('setting budgets', () => {
  it('fills later periods of the year without changing the ones already set', async () => {
    const team = await createTeam();
    await setBudget(team.id, { date: '2030-11-10', amount: '700.00' });
    expect(await setBudget(team.id, { date: '2030-09-15', repeat: true })).toBe(3);
    const { months } = await summary(team.id, clerk, 'MONTH', '2030-09-01');
    expect(months.slice(7).map((month) => month.budget)).toEqual([
      null,
      '1000.00',
      '1000.00',
      '700.00',
      '1000.00',
    ]);
    // Running it again changes only the chosen month.
    expect(await setBudget(team.id, { date: '2030-09-15', repeat: true })).toBe(1);
  });

  it('is refused for closed departments, bad amounts and people without the role', async () => {
    const team = await createTeam();
    for (const person of [team.manager, team.employee]) {
      const response = await person.call('put', '/budgets').send(budgetInput(team.id));
      expect(response.status).toBe(403);
    }
    for (const bad of [{ amount: '0' }, { warnAt: 100 }, { date: '0001-01-01' }]) {
      const response = await clerk.call('put', '/budgets').send(budgetInput(team.id, bad));
      expect(response.status).toBe(400);
    }
    await test.prisma.department.update({ where: { id: team.id }, data: { isActive: false } });
    const closed = await clerk.call('put', '/budgets').send(budgetInput(team.id));
    expect(closed.status).toBe(400);
  });

  it('is written to the audit log', async () => {
    const team = await createTeam();
    await setBudget(team.id);
    await setBudget(team.id, { amount: '2000.00' });
    const id = (await summary(team.id)).budget?.id ?? '';
    expect((await team.manager.call('delete', `/budgets/${id}`)).status).toBe(403);
    expect((await admin.call('delete', `/budgets/${id}`)).status).toBe(204);
    expect((await admin.call('delete', `/budgets/${id}`)).status).toBe(404);
    expect((await summary(team.id)).budget).toBeNull();
    const log = await test.prisma.auditLog.findMany({
      where: { entityId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(log.map((entry) => entry.action)).toEqual([
      'budget.created',
      'budget.updated',
      'budget.removed',
    ]);
    expect(log[2]?.before).toMatchObject({ amount: '2000.00' });
  });
});

describe('access to budgets', () => {
  it('gives managers their own departments and those below them', async () => {
    const team = await createTeam();
    const other = await createTeam();
    for (const person of [team.manager, team.director]) {
      const { departments } = (await person.call('get', '/budgets')).body as BudgetOverview;
      expect(departments.map((row) => row.department.id)).toEqual([team.id]);
      expect((await person.call('get', `/budgets/departments/${other.id}`)).status).toBe(404);
    }
    const { departments } = (await admin.call('get', '/budgets')).body as BudgetOverview;
    const ids = departments.map((row) => row.department.id);
    expect(ids).toEqual(expect.arrayContaining([team.id, other.id]));
    expect((await team.employee.call('get', '/budgets')).status).toBe(403);
  });

  it('shows the effect of a decision to the person deciding, and only to them', async () => {
    const team = await createTeam();
    await setBudget(team.id);
    await setBudget(team.id, { period: 'YEAR', amount: '10000.00' });
    await approvedClaim(team, '500.00');
    const { id } = await claim(team, '400.00');
    expect((await open(team.manager, id)).budgetImpact).toMatchObject([
      { period: 'MONTH', percentBefore: 50, percentAfter: 90, stateAfter: 'WARNING' },
      { period: 'YEAR', percentBefore: 5, percentAfter: 9, stateAfter: 'OK' },
    ]);
    expect((await open(team.employee, id)).budgetImpact).toEqual([]);

    const invoice = await createInvoice(team.id, '600.00');
    expect(invoice.budgetImpact[0]).toMatchObject({ percentAfter: 110, stateAfter: 'FULL' });
  });
});
