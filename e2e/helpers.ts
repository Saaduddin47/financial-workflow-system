import { randomUUID } from 'node:crypto';
import { type APIRequestContext, type Browser, expect, type Page } from '@playwright/test';

/** The demo accounts from apps/api/prisma/seed.ts. */
export const PASSWORD = 'Local-Demo-Only-1';

export type Account =
  | 'admin'
  | 'director'
  | 'eng.manager'
  | 'sales.manager'
  | 'finance.one'
  | 'finance.two'
  | 'engineer'
  | 'sales';

/** Opens a separate browser session and signs in through the form. */
export async function signIn(browser: Browser, account: Account): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  // A blocked script or style means the security policy and the app disagree.
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`Blocked by the security policy: ${event.violatedDirective}`);
    });
  });
  page.on('console', (message) => {
    expect(message.text()).not.toContain('Blocked by the security policy');
  });
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${account}@finance.example`);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Good');
  return page;
}

export interface Client {
  get: (path: string) => ReturnType<APIRequestContext['get']>;
  post: (path: string, data?: object) => ReturnType<APIRequestContext['post']>;
  upload: (path: string, text: string) => ReturnType<APIRequestContext['post']>;
}

/** Signs in without a browser, for steps that another test already does on screen. */
export async function signInToApi(request: APIRequestContext, account: Account): Promise<Client> {
  const response = await request.post('/api/auth/login', {
    data: { email: `${account}@finance.example`, password: PASSWORD },
  });
  expect(response.status()).toBe(200);
  const { accessToken } = (await response.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${accessToken}` };
  return {
    get: (path) => request.get(`/api${path}`, { headers }),
    post: (path, data) => request.post(`/api${path}`, { headers, data }),
    upload: (path, text) =>
      request.post(`/api${path}`, { headers, multipart: { file: receipt(text) } }),
  };
}

export const receipt = (text: string = randomUUID()) => ({
  name: 'receipt.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from(`%PDF-1.4\n${text}`),
});

export interface Expense {
  id: string;
  number: string;
  status: string;
  decisionStepId: string | null;
}

export const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

/** An expense with a receipt that is waiting for the manager. */
export async function submitExpense(person: Client, amount: string): Promise<Expense> {
  const categories = (await (await person.get('/expense-categories')).json()) as {
    id: string;
    name: string;
  }[];
  const created = await person.post('/expenses', {
    amount,
    expenseDate: today(),
    categoryId: categories.find(({ name }) => name === 'Training')?.id,
    merchant: `Shop ${randomUUID().slice(0, 8)}`,
    invoiceNumber: null,
    description: 'End-to-end test',
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as Expense;
  expect((await person.upload(`/expenses/${id}/documents`, randomUUID())).status()).toBe(201);
  expect((await person.post(`/expenses/${id}/submit`)).status()).toBe(200);
  return readExpense(person, id);
}

export async function readExpense(person: Client, id: string): Promise<Expense> {
  const response = await person.get(`/expenses/${id}`);
  expect(response.status()).toBe(200);
  return (await response.json()) as Expense;
}

export async function approve(person: Client, id: string) {
  const { decisionStepId } = await readExpense(person, id);
  return person.post(`/approvals/${decisionStepId}/decision`, {
    decision: 'APPROVE',
    comment: null,
  });
}
