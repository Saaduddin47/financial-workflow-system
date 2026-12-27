import { randomUUID } from 'node:crypto';
import {
  companyToday,
  type ExpenseDetail,
  type InvoiceDetail,
  type NotificationList,
  type Page,
  type Payment,
  type PaymentStatus,
  type Reimbursement,
  type ReimbursementSummary,
  type Vendor,
} from '@finance/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCategoryIn,
  createDraft,
  decide,
  open,
  type Person,
  signInTo,
  submit,
} from './people-helpers.js';
import { createTestApp, type TestApp } from './test-app.js';

let test: TestApp;
let manager: Person;
let employee: Person;
let clerk: Person;
let reviewer: Person;
let admin: Person;
let departmentId: string;

beforeAll(async () => {
  test = await createTestApp();
  const director = await signInTo(test, { role: 'MANAGER' });
  manager = await signInTo(test, { role: 'MANAGER', managerId: director.user.id });
  employee = await signInTo(test, { managerId: manager.user.id });
  clerk = await signInTo(test, { role: 'FINANCE' });
  reviewer = await signInTo(test, { role: 'FINANCE' });
  admin = await signInTo(test, { role: 'ADMIN' });
  const key = randomUUID();
  const department = await test.prisma.department.create({
    data: { name: key, code: key.slice(0, 18).toUpperCase() },
  });
  departmentId = department.id;
});

afterAll(async () => {
  await test.app.close();
});

const vendorInput = (overrides: Record<string, unknown> = {}) => ({
  name: `Vendor ${randomUUID()}`,
  taxId: null,
  email: null,
  phone: null,
  isActive: true,
  ...overrides,
});

async function createVendor(overrides: Record<string, unknown> = {}): Promise<Vendor> {
  const response = await clerk.call('post', '/vendors').send(vendorInput(overrides));
  expect(response.status).toBe(201);
  return response.body as Vendor;
}

const invoiceInput = (vendorId: string, overrides: Record<string, unknown> = {}) => ({
  vendorId,
  departmentId,
  invoiceNumber: `INV/${randomUUID()}`,
  amount: '500.00',
  invoiceDate: companyToday(),
  dueDate: companyToday(),
  description: 'Hosting for the month',
  ...overrides,
});

const attachTo = (person: Person, id: string, text: string = randomUUID()) =>
  person
    .call('post', `/invoices/${id}/document`)
    .attach('file', Buffer.from(`%PDF-1.4\n${text}`), 'invoice.pdf');

/** Entered by the clerk, with its document, and ready for the reviewer. */
async function createInvoice(
  overrides: Record<string, unknown> & { vendorId?: string } = {},
): Promise<InvoiceDetail> {
  const vendorId = overrides.vendorId ?? (await createVendor()).id;
  const created = await clerk.call('post', '/invoices').send(invoiceInput(vendorId, overrides));
  expect(created.status).toBe(201);
  const attached = await attachTo(clerk, (created.body as InvoiceDetail).id);
  expect(attached.status).toBe(201);
  return attached.body as InvoiceDetail;
}

const review = (person: Person, id: string, input: Record<string, unknown>) =>
  person.call('post', `/invoices/${id}/review`).send(input);

async function getInvoice(id: string, person = reviewer): Promise<InvoiceDetail> {
  const response = await person.call('get', `/invoices/${id}`);
  expect(response.status).toBe(200);
  return response.body as InvoiceDetail;
}

async function submitClaim(overrides: Record<string, unknown> = {}, person = employee) {
  const category = await createCategoryIn(test);
  const { id } = await createDraft(person, category.id, overrides);
  return { id, response: await submit(person, id) };
}

/** Approved by the manager, then by the clerk. */
async function approvedExpense(overrides: Record<string, unknown> = {}): Promise<ExpenseDetail> {
  const { id } = await submitClaim(overrides);
  await decide(manager, id);
  await decide(clerk, id);
  return open(employee, id);
}

const paymentFor = (source: { expenseId: string } | { invoiceId: string }) =>
  test.prisma.payment.findFirstOrThrow({ where: source });

const act = (person: Person, id: string, action: 'authorize' | 'cancel-authorization') =>
  person.call('post', `/payments/${id}/${action}`);

const transfer = (overrides: Record<string, unknown> = {}) => ({
  method: 'BANK_TRANSFER',
  reference: `UTR-${randomUUID()}`,
  paidOn: companyToday(),
  ...overrides,
});

const record = (person: Person, id: string, input = transfer()) =>
  person.call('post', `/payments/${id}/record`).send(input);

async function findListed(person: Person, status: PaymentStatus, search: string) {
  const query = new URLSearchParams({ status, search }).toString();
  const { items } = (await person.call('get', `/payments?${query}`)).body as Page<Payment>;
  return items;
}

describe('vendors', () => {
  it('are managed by finance and administrators only', async () => {
    for (const person of [employee, manager]) {
      for (const path of ['/vendors', '/invoices', '/payments', '/payments/summary']) {
        expect((await person.call('get', path)).status).toBe(403);
      }
      expect((await person.call('post', '/vendors').send(vendorInput())).status).toBe(403);
    }
    expect((await admin.call('post', '/vendors').send(vendorInput())).status).toBe(201);
  });

  it('cannot be entered twice under a slightly different name or the same GSTIN', async () => {
    const key = randomUUID();
    const taxId = `29ABCDE${String(Date.now()).slice(-4)}F1Z5`;
    const vendor = await createVendor({ name: `Blue Lotus ${key}`, taxId });

    const sameName = await clerk
      .call('post', '/vendors')
      .send(vendorInput({ name: `BLUE-LOTUS ${key}.` }));
    expect(sameName.status).toBe(409);
    expect((await clerk.call('post', '/vendors').send(vendorInput({ taxId }))).status).toBe(409);
    expect(
      (await clerk.call('post', '/vendors').send(vendorInput({ taxId: 'NOT-A-GSTIN' }))).status,
    ).toBe(400);

    const closed = await clerk
      .call('put', `/vendors/${vendor.id}`)
      .send(vendorInput({ name: vendor.name, taxId, isActive: false }));
    expect(closed.body).toMatchObject({ isActive: false });
    const refused = await clerk.call('post', '/invoices').send(invoiceInput(vendor.id));
    expect(refused.status).toBe(400);
  });
});

describe('invoice review', () => {
  it('refuses the same invoice twice, however the number is written', async () => {
    const number = randomUUID();
    const { vendor } = await createInvoice({ invoiceNumber: `INV/${number}` });
    const repeat = await clerk
      .call('post', '/invoices')
      .send(invoiceInput(vendor.id, { invoiceNumber: `inv ${number}` }));
    expect(repeat.status).toBe(409);
    // Two vendors can use the same number.
    await createInvoice({ invoiceNumber: `INV/${number}` });
  });

  it('needs a document and a second person', async () => {
    const vendor = await createVendor();
    const created = await clerk.call('post', '/invoices').send(invoiceInput(vendor.id));
    const { id } = created.body as InvoiceDetail;
    expect((await review(reviewer, id, { decision: 'VERIFY' })).status).toBe(409);

    await attachTo(clerk, id);
    expect((await getInvoice(id, clerk)).canReview).toBe(false);
    expect((await review(clerk, id, { decision: 'VERIFY' })).status).toBe(409);

    // Changing it makes the reviewer the one who entered it.
    const edit = await reviewer.call('put', `/invoices/${id}`).send(invoiceInput(vendor.id));
    expect(edit.status).toBe(200);
    expect((await review(reviewer, id, { decision: 'VERIFY' })).status).toBe(409);

    const verified = await review(clerk, id, { decision: 'VERIFY' });
    expect(verified.body).toMatchObject({ status: 'VERIFIED', payment: { status: 'READY' } });
    expect((await clerk.call('put', `/invoices/${id}`).send(invoiceInput(vendor.id))).status).toBe(
      409,
    );
    expect((await attachTo(clerk, id)).status).toBe(409);
  });

  it('keeps the document private and opens it through a temporary link', async () => {
    const { id } = await createInvoice();
    expect((await employee.call('get', `/invoices/${id}/document/link`)).status).toBe(403);
    const link = await reviewer.call('get', `/invoices/${id}/document/link`);
    const file = await fetch((link.body as { url: string }).url);
    expect(await file.text()).toContain('%PDF-1.4');
  });

  it('requires a reason to reject, and can be reopened and corrected', async () => {
    const { id, vendor } = await createInvoice();
    expect((await review(reviewer, id, { decision: 'REJECT', comment: '' })).status).toBe(400);
    const rejected = await review(reviewer, id, {
      decision: 'REJECT',
      comment: 'The amount is wrong',
    });
    expect(rejected.body).toMatchObject({ status: 'REJECTED', payment: null });

    expect((await clerk.call('post', `/invoices/${id}/reopen`)).body).toMatchObject({
      status: 'RECEIVED',
      reviewComment: null,
    });
    const corrected = await clerk
      .call('put', `/invoices/${id}`)
      .send(invoiceInput(vendor.id, { amount: '450' }));
    expect(corrected.body).toMatchObject({ amount: '450.00' });
  });

  it('warns about a reused document and a similar invoice', async () => {
    const first = await createInvoice();
    const second = await createInvoice({ vendorId: first.vendor.id });
    expect((await getInvoice(second.id)).warnings).toMatchObject([{ related: { id: first.id } }]);

    const other = await createInvoice({ amount: '501' });
    const text = randomUUID();
    await attachTo(clerk, first.id, text);
    await attachTo(clerk, other.id, text);
    expect((await getInvoice(other.id)).warnings).toMatchObject([
      { message: 'The same document is attached to another invoice', related: { id: first.id } },
    ]);
  });
});

describe('matching invoices to expenses', () => {
  it('settles an invoice that an employee already paid, without paying the vendor', async () => {
    const vendor = await createVendor();
    const invoiceNumber = randomUUID();
    const expense = await approvedExpense({ merchant: vendor.name, invoiceNumber, amount: '500' });
    const invoice = await createInvoice({ vendorId: vendor.id, invoiceNumber });
    expect((await getInvoice(invoice.id)).possibleMatches).toMatchObject([
      { canMatch: true, reason: 'Same invoice number', expense: { id: expense.id } },
    ]);

    const match = { decision: 'MATCH', expenseId: expense.id };
    expect((await review(reviewer, invoice.id, match)).body).toMatchObject({
      status: 'MATCHED',
      payment: null,
      matchedExpense: { id: expense.id },
    });
    expect((await open(clerk, expense.id)).matchedInvoice).toMatchObject({ id: invoice.id });
    expect((await open(employee, expense.id)).matchedInvoice).toBeNull();

    const another = await createInvoice();
    expect((await review(reviewer, another.id, match)).status).toBe(409);
  });

  it('accepts only approved expenses of the same amount', async () => {
    const invoice = await createInvoice();
    const waiting = await submitClaim({ amount: '500' });
    const different = await approvedExpense({ amount: '499' });
    for (const expenseId of [waiting.id, different.id]) {
      const response = await review(reviewer, invoice.id, { decision: 'MATCH', expenseId });
      expect(response.status).toBe(409);
    }
  });

  it('flags a claim for a bill the company received, and blocks it once payment starts', async () => {
    const invoice = await createInvoice();
    const claim = {
      merchant: invoice.vendor.name,
      invoiceNumber: invoice.invoiceNumber,
      amount: '500',
    };
    const flagged = await submitClaim(claim);
    expect(flagged.response.status).toBe(200);
    expect((await open(clerk, flagged.id)).findings).toMatchObject([{ effect: 'FLAG' }]);
    await employee.call('post', `/expenses/${flagged.id}/withdraw`);

    await review(reviewer, invoice.id, { decision: 'VERIFY' });
    const { id } = await paymentFor({ invoiceId: invoice.id });
    expect((await act(clerk, id, 'authorize')).status).toBe(204);
    const blocked = await submit(employee, flagged.id);
    expect(blocked.status).toBe(409);
    expect(blocked.body).toMatchObject({
      message: 'The company is already paying this invoice directly',
    });
  });
});

describe('payments', () => {
  it('reimburse an approved expense after a second person authorizes it', async () => {
    const expense = await approvedExpense();
    expect(expense.payment).toMatchObject({ status: 'READY' });
    const { id } = await paymentFor({ expenseId: expense.id });

    expect(await findListed(clerk, 'READY', expense.number)).toMatchObject([{ canAct: false }]);
    expect(await findListed(reviewer, 'READY', expense.number)).toMatchObject([
      { id, canAct: true, amount: '100.00', source: { number: expense.number } },
    ]);
    expect((await record(clerk, id)).status).toBe(409);
    expect((await act(clerk, id, 'authorize')).status).toBe(409);
    expect((await act(reviewer, id, 'authorize')).status).toBe(204);

    const input = transfer();
    expect((await record(clerk, id, input)).status).toBe(204);
    expect((await open(employee, expense.id)).payment).toMatchObject({
      status: 'PAID',
      reference: input.reference,
      paidOn: companyToday(),
    });

    // A correction is recorded, but the employee is told only once.
    const corrected = transfer({ method: 'UPI' });
    expect((await record(clerk, id, corrected)).status).toBe(204);
    const { items } = (await employee.call('get', '/notifications')).body as NotificationList;
    const paid = items.filter((n) => n.expenseId === expense.id && n.type === 'EXPENSE_PAID');
    expect(paid).toHaveLength(1);
    const log = await test.prisma.auditLog.findMany({
      where: { entityType: 'Payment', entityId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(log.map((entry) => entry.action)).toEqual([
      'payment.authorized',
      'payment.paid',
      'payment.corrected',
    ]);
    expect(log[2]?.before).toMatchObject({ reference: input.reference });
    expect(log[2]?.after).toMatchObject({ reference: corrected.reference });
  });

  it('need a reference and a date that is not in the future', async () => {
    const { id } = await paymentFor({ expenseId: (await approvedExpense()).id });
    await act(reviewer, id, 'authorize');
    expect((await record(clerk, id, transfer({ reference: '' }))).status).toBe(400);
    expect((await record(clerk, id, transfer({ paidOn: '2999-01-01' }))).status).toBe(400);
  });

  it('are never handled by the person who receives the money', async () => {
    const { id: expenseId } = await submitClaim({}, reviewer);
    await decide(admin, expenseId);
    await decide(clerk, expenseId);
    const { id } = await paymentFor({ expenseId });
    expect((await act(reviewer, id, 'authorize')).status).toBe(409);

    const other = await signInTo(test, { role: 'FINANCE' });
    expect((await act(other, id, 'authorize')).status).toBe(204);
    expect((await act(reviewer, id, 'cancel-authorization')).status).toBe(409);
    expect((await record(reviewer, id)).status).toBe(409);
  });

  it('cannot be authorized by the person who verified the invoice', async () => {
    const invoice = await createInvoice();
    await review(reviewer, invoice.id, { decision: 'VERIFY' });
    const { id } = await paymentFor({ invoiceId: invoice.id });
    expect((await act(reviewer, id, 'authorize')).status).toBe(409);
    expect((await act(clerk, id, 'authorize')).status).toBe(204);

    expect((await reviewer.call('post', `/invoices/${invoice.id}/reopen`)).status).toBe(409);
    expect((await act(reviewer, id, 'cancel-authorization')).status).toBe(204);
    expect((await reviewer.call('post', `/invoices/${invoice.id}/reopen`)).status).toBe(200);
    expect(await test.prisma.payment.count({ where: { id } })).toBe(0);
  });

  it('are authorized once when two people press the button together', async () => {
    const { id } = await paymentFor({ expenseId: (await approvedExpense()).id });
    const results = await Promise.all([
      act(reviewer, id, 'authorize'),
      act(admin, id, 'authorize'),
    ]);
    expect(results.map((response) => response.status).sort()).toEqual([204, 409]);
  });

  it('stay consistent when an invoice is reopened during authorization', async () => {
    for (let round = 0; round < 5; round += 1) {
      const invoice = await createInvoice();
      await review(reviewer, invoice.id, { decision: 'VERIFY' });
      const { id } = await paymentFor({ invoiceId: invoice.id });
      const [authorized, reopened] = await Promise.all([
        act(clerk, id, 'authorize'),
        clerk.call('post', `/invoices/${invoice.id}/reopen`),
      ]);
      const after = await getInvoice(invoice.id);
      if (authorized.status === 204) {
        expect(reopened.status).toBe(409);
        expect(after).toMatchObject({ status: 'VERIFIED', payment: { status: 'AUTHORIZED' } });
      } else {
        expect(authorized.status).toBe(404);
        expect(after).toMatchObject({ status: 'RECEIVED', payment: null });
      }
    }
  });
});

describe('reimbursements', () => {
  it('show people their own money only', async () => {
    const person = await signInTo(test, { managerId: manager.user.id });
    const { id: expenseId } = await submitClaim({ amount: '750.50' }, person);
    await decide(manager, expenseId);
    await decide(clerk, expenseId);

    const list = async (viewer: Person) =>
      (await viewer.call('get', '/reimbursements')).body as Page<Reimbursement>;
    const totals = async () =>
      (await person.call('get', '/reimbursements/summary')).body as ReimbursementSummary;
    expect((await list(person)).items).toMatchObject([
      { status: 'READY', amount: '750.50', expense: { id: expenseId } },
    ]);
    expect(await totals()).toEqual({ toCome: '750.50', paidThisYear: '0.00' });
    expect((await list(employee)).items.map((item) => item.expense.id)).not.toContain(expenseId);

    const { id } = await paymentFor({ expenseId });
    await act(reviewer, id, 'authorize');
    await record(clerk, id);
    expect(await totals()).toEqual({ toCome: '0.00', paidThisYear: '750.50' });
  });
});
