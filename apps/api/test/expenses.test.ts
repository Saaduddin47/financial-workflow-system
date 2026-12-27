import { randomUUID } from 'node:crypto';
import { companyToday, type ExpenseDetail } from '@finance/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../src/generated/prisma/client.js';
import { createTestApp, createUser, TEST_PASSWORD, type TestApp } from './test-app.js';

type Method = 'get' | 'post' | 'put' | 'delete';

let test: TestApp;

beforeAll(async () => {
  test = await createTestApp();
});

afterAll(async () => {
  await test.app.close();
});

async function signIn(overrides: { role?: Role; managerId?: string } = {}) {
  const user = await createUser(test.prisma, overrides);
  const response = await request(test.server)
    .post('/api/auth/login')
    .send({ email: user.email, password: TEST_PASSWORD });
  const { accessToken } = response.body as { accessToken: string };
  const call = (method: Method, path: string) =>
    request(test.server)[method](`/api${path}`).set('Authorization', `Bearer ${accessToken}`);
  return { user, call };
}

type Person = Awaited<ReturnType<typeof signIn>>;

/** Each test uses its own category, so rules from one test never affect another. */
const createCategory = () => test.prisma.expenseCategory.create({ data: { name: randomUUID() } });

async function createDraft(
  person: Person,
  categoryId: string,
  overrides: Record<string, unknown> = {},
): Promise<ExpenseDetail> {
  const response = await person.call('post', '/expenses').send({
    categoryId,
    merchant: `Shop ${randomUUID()}`,
    invoiceNumber: null,
    amount: '100.00',
    expenseDate: companyToday(),
    description: 'Team supplies',
    ...overrides,
  });
  expect(response.status).toBe(201);
  return response.body as ExpenseDetail;
}

const pdf = (text: string = randomUUID()) => Buffer.from(`%PDF-1.4\n${text}`);

const attach = (person: Person, id: string, content: Buffer, name = 'receipt.pdf') =>
  person.call('post', `/expenses/${id}/documents`).attach('file', content, name);

const submit = (person: Person, id: string) => person.call('post', `/expenses/${id}/submit`);

describe('expense lifecycle', () => {
  it('goes from draft to submitted and back, and records each step', async () => {
    const employee = await signIn();
    const category = await createCategory();
    const draft = await createDraft(employee, category.id, { amount: '1234.5' });
    expect(draft).toMatchObject({ status: 'DRAFT', amount: '1234.50' });
    expect(draft.number).toMatch(/^EXP-\d{6,}$/);

    const submitted = await submit(employee, draft.id);
    expect(submitted.status).toBe(200);
    expect(submitted.body).toMatchObject({ status: 'SUBMITTED' });

    const edit = await employee.call('put', `/expenses/${draft.id}`).send({
      categoryId: category.id,
      merchant: 'Changed',
      invoiceNumber: null,
      amount: '1',
      expenseDate: companyToday(),
      description: 'Changed later',
    });
    expect(edit.status).toBe(409);
    expect((await employee.call('delete', `/expenses/${draft.id}`)).status).toBe(409);
    expect((await attach(employee, draft.id, pdf())).status).toBe(409);

    const withdrawn = await employee.call('post', `/expenses/${draft.id}/withdraw`);
    expect(withdrawn.body).toMatchObject({ status: 'DRAFT', submittedAt: null });
    expect((await employee.call('delete', `/expenses/${draft.id}`)).status).toBe(204);

    const entries = await test.prisma.auditLog.findMany({
      where: { entityId: draft.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(entries.map((entry) => entry.action)).toEqual([
      'expense.created',
      'expense.submitted',
      'expense.withdrawn',
      'expense.deleted',
    ]);
  });

  it.each([
    ['zero', { amount: '0' }],
    ['a negative amount', { amount: '-5' }],
    ['three decimals', { amount: '1.234' }],
    ['a future date', { expenseDate: '2999-01-01' }],
    ['an impossible date', { expenseDate: '2026-02-30' }],
  ])('rejects %s', async (_name, change) => {
    const employee = await signIn();
    const category = await createCategory();
    const response = await employee.call('post', '/expenses').send({
      categoryId: category.id,
      merchant: 'Shop',
      invoiceNumber: null,
      amount: '10',
      expenseDate: companyToday(),
      description: 'Team supplies',
      ...change,
    });
    expect(response.status).toBe(400);
  });

  it('submits only once when the button is pressed twice', async () => {
    const employee = await signIn();
    const draft = await createDraft(employee, (await createCategory()).id);
    const results = await Promise.all([submit(employee, draft.id), submit(employee, draft.id)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
  });
});

describe('who can see an expense', () => {
  it('keeps drafts private and shows submitted ones to the reporting line and finance', async () => {
    const director = await signIn({ role: 'MANAGER' });
    const manager = await signIn({ role: 'MANAGER', managerId: director.user.id });
    const employee = await signIn({ managerId: manager.user.id });
    const otherManager = await signIn({ role: 'MANAGER' });
    const colleague = await signIn({ managerId: manager.user.id });
    const finance = await signIn({ role: 'FINANCE' });
    const draft = await createDraft(employee, (await createCategory()).id);
    const statusFor = async (person: Person) =>
      (await person.call('get', `/expenses/${draft.id}`)).status;

    for (const person of [director, manager, otherManager, colleague, finance]) {
      expect(await statusFor(person)).toBe(404);
    }

    await submit(employee, draft.id);
    for (const person of [employee, director, manager, finance]) {
      expect(await statusFor(person)).toBe(200);
    }
    for (const person of [otherManager, colleague]) {
      expect(await statusFor(person)).toBe(404);
    }

    const team = await manager.call('get', '/expenses?scope=others');
    expect((team.body as { items: { id: string }[] }).items.map((item) => item.id)).toEqual([
      draft.id,
    ]);
    const colleagueList = await colleague.call('get', '/expenses?scope=others');
    expect(colleagueList.body).toMatchObject({ total: 0 });
  });

  it('lets only the owner change, submit or withdraw it', async () => {
    const manager = await signIn({ role: 'MANAGER' });
    const employee = await signIn({ managerId: manager.user.id });
    const admin = await signIn({ role: 'ADMIN' });
    const draft = await createDraft(employee, (await createCategory()).id);
    expect((await submit(manager, draft.id)).status).toBe(404);
    expect((await attach(admin, draft.id, pdf())).status).toBe(404);
    await submit(employee, draft.id);
    expect((await admin.call('post', `/expenses/${draft.id}/withdraw`)).status).toBe(404);
  });
});

describe('documents', () => {
  it('stores a file encrypted and opens it through a temporary link', async () => {
    const employee = await signIn();
    const draft = await createDraft(employee, (await createCategory()).id);
    const content = pdf();
    const response = await attach(employee, draft.id, content, 'रसीद.pdf');
    expect(response.status).toBe(201);
    const [document] = (response.body as ExpenseDetail).documents;
    expect(document).toMatchObject({ fileName: 'रसीद.pdf', contentType: 'application/pdf' });

    const link = await employee.call('get', `/expenses/${draft.id}/documents/${document?.id}/link`);
    const { url } = link.body as { url: string };
    const file = await fetch(url);
    expect(file.status).toBe(200);
    expect(file.headers.get('x-amz-server-side-encryption')).toBe('AES256');
    expect(Buffer.from(await file.arrayBuffer()).equals(content)).toBe(true);
    expect((await fetch(url.split('?')[0] ?? '')).status).toBe(403);

    await employee.call('delete', `/expenses/${draft.id}/documents/${document?.id}`);
    expect((await fetch(url)).status).toBe(404);
  });

  it('checks the content, not the file name', async () => {
    const employee = await signIn();
    const draft = await createDraft(employee, (await createCategory()).id);
    const fake = Buffer.from('<script>alert(1)</script>');
    expect((await attach(employee, draft.id, fake, 'receipt.pdf')).status).toBe(415);
    const large = Buffer.concat([pdf(), Buffer.alloc(10 * 1024 * 1024)]);
    expect((await attach(employee, draft.id, large)).status).toBe(413);
  });

  it('refuses the same file twice on one expense', async () => {
    const employee = await signIn();
    const draft = await createDraft(employee, (await createCategory()).id);
    const content = pdf();
    expect((await attach(employee, draft.id, content)).status).toBe(201);
    expect((await attach(employee, draft.id, content)).status).toBe(409);
  });
});

describe('policy checks', () => {
  it('blocks submission until the rule is met, and shows the reason on the draft', async () => {
    const employee = await signIn();
    const category = await createCategory();
    await test.prisma.policyRule.create({
      data: {
        name: 'Receipts',
        type: 'RECEIPT_REQUIRED',
        effect: 'BLOCK',
        categoryId: category.id,
      },
    });
    const draft = await createDraft(employee, category.id);
    expect(draft.findings).toMatchObject([{ effect: 'BLOCK' }]);
    expect((await submit(employee, draft.id)).status).toBe(409);
    await attach(employee, draft.id, pdf());
    expect((await submit(employee, draft.id)).status).toBe(200);
  });

  it('applies a rule only to its role, and keeps the flag after the rule changes', async () => {
    const employee = await signIn();
    const manager = await signIn({ role: 'MANAGER' });
    const category = await createCategory();
    const rule = await test.prisma.policyRule.create({
      data: {
        name: 'Small purchases',
        type: 'MAX_AMOUNT',
        effect: 'FLAG',
        amount: '50',
        role: 'EMPLOYEE',
        categoryId: category.id,
      },
    });
    const flagged = await createDraft(employee, category.id);
    const allowed = await createDraft(manager, category.id);
    expect((await submit(employee, flagged.id)).body).toMatchObject({
      findings: [{ effect: 'FLAG' }],
    });
    expect((await submit(manager, allowed.id)).body).toMatchObject({ findings: [] });

    await test.prisma.policyRule.update({ where: { id: rule.id }, data: { isActive: false } });
    const later = await employee.call('get', `/expenses/${flagged.id}`);
    expect((later.body as ExpenseDetail).findings).toHaveLength(1);
  });

  it('holds a monthly limit when two expenses are submitted at the same moment', async () => {
    const employee = await signIn();
    const category = await createCategory();
    await test.prisma.policyRule.create({
      data: {
        name: 'Monthly',
        type: 'PERIOD_LIMIT',
        effect: 'BLOCK',
        amount: '150',
        period: 'MONTH',
        categoryId: category.id,
      },
    });
    const drafts = await Promise.all([
      createDraft(employee, category.id),
      createDraft(employee, category.id),
    ]);
    const results = await Promise.all(drafts.map((draft) => submit(employee, draft.id)));
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
  });

  it('lets only administrators change rules and categories', async () => {
    const employee = await signIn();
    const admin = await signIn({ role: 'ADMIN' });
    const category = await createCategory();
    const rule = {
      name: 'Old claims',
      type: 'MAX_AGE_DAYS',
      effect: 'FLAG',
      days: 90,
      categoryId: category.id,
      role: null,
      isActive: true,
    };
    expect((await employee.call('post', '/policies').send(rule)).status).toBe(403);
    const created = await admin.call('post', '/policies').send(rule);
    expect(created.status).toBe(201);

    // Changing the type must clear the settings of the old one.
    const { id } = created.body as { id: string };
    const { days: _days, ...rest } = rule;
    const updated = await admin
      .call('put', `/policies/${id}`)
      .send({ ...rest, type: 'MAX_AMOUNT', amount: '75' });
    expect(updated.body).toMatchObject({ type: 'MAX_AMOUNT', amount: '75.00', days: null });

    const name = randomUUID();
    const add = () => admin.call('post', '/expense-categories').send({ name, isActive: true });
    expect((await add()).status).toBe(201);
    expect((await add()).status).toBe(409);
  });
});

describe('duplicate checks', () => {
  it('blocks a repeated invoice from anyone without revealing whose it was', async () => {
    const first = await signIn();
    const second = await signIn();
    const category = await createCategory();
    const merchant = `Acme ${randomUUID()}`;
    const original = await createDraft(first, category.id, { merchant, invoiceNumber: 'INV-01/A' });
    await submit(first, original.id);

    const repeat = await createDraft(second, category.id, {
      merchant: merchant.toUpperCase(),
      invoiceNumber: 'inv 01a',
      amount: '999',
    });
    expect(repeat.findings).toMatchObject([{ effect: 'BLOCK', related: null }]);
    expect((await submit(second, repeat.id)).status).toBe(409);
  });

  it('flags a reused document and a matching purchase', async () => {
    const employee = await signIn();
    const category = await createCategory();
    const receipt = pdf();
    const original = await createDraft(employee, category.id, { merchant: 'Corner Cafe' });
    await attach(employee, original.id, receipt);
    await submit(employee, original.id);

    const sameFile = await createDraft(employee, category.id, { amount: '55' });
    const attached = await attach(employee, sameFile.id, receipt);
    expect((attached.body as ExpenseDetail).findings).toMatchObject([
      { effect: 'FLAG', related: { id: original.id } },
    ]);

    const samePurchase = await createDraft(employee, category.id, { merchant: 'corner cafe' });
    expect(samePurchase.findings).toMatchObject([{ effect: 'FLAG', related: { id: original.id } }]);
    expect((await submit(employee, samePurchase.id)).status).toBe(200);
  });
});
