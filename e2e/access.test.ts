import { expect, test } from '@playwright/test';
import { type Account, approve, readExpense, signIn, signInToApi, submitExpense } from './helpers';

test('each role only reaches its own pages', async ({ browser }) => {
  const allowed: [Account, string[]][] = [
    ['engineer', []],
    ['eng.manager', ['/approvals', '/budgets', '/reports', '/people']],
    [
      'finance.one',
      ['/approvals', '/budgets', '/reports', '/people', '/invoices', '/payments', '/audit'],
    ],
  ];
  const guarded = [
    '/approvals',
    '/budgets',
    '/reports',
    '/people',
    '/invoices',
    '/payments',
    '/audit',
  ];
  for (const [account, pages] of allowed) {
    const page = await signIn(browser, account);
    for (const path of guarded) {
      await page.goto(path);
      const expected = pages.includes(path) ? path : '/';
      await expect(page, `${account} opens ${path}`).toHaveURL((url) => url.pathname === expected);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
    await page.context().close();
  }
});

test('the API refuses what the screens hide', async ({ request }) => {
  const sales = await signInToApi(request, 'sales');
  const engineer = await signInToApi(request, 'engineer');
  const otherManager = await signInToApi(request, 'sales.manager');
  const manager = await signInToApi(request, 'eng.manager');
  const { id, number } = await submitExpense(engineer, '750.00');

  // People outside the reporting line cannot even see that the expense exists.
  expect((await sales.get(`/expenses/${id}`)).status()).toBe(404);
  expect((await otherManager.get(`/expenses/${id}`)).status()).toBe(404);

  const { decisionStepId } = await readExpense(manager, id);
  for (const person of [engineer, sales, otherManager]) {
    const response = await person.post(`/approvals/${decisionStepId}/decision`, {
      decision: 'APPROVE',
      comment: null,
    });
    expect(response.ok()).toBe(false);
  }
  expect((await readExpense(engineer, id)).status, number).toBe('SUBMITTED');

  for (const path of ['/reports/departments', '/audit-log', '/invoices', '/payments']) {
    expect((await sales.get(path)).status(), path).toBe(403);
  }
  expect((await otherManager.get('/reports/invoices')).status()).toBe(403);
  expect((await request.get('/api/expenses')).status()).toBe(401);
});

test('simultaneous decisions and payments count only once', async ({ request }) => {
  const engineer = await signInToApi(request, 'engineer');
  const manager = await signInToApi(request, 'eng.manager');
  const one = await signInToApi(request, 'finance.one');
  const two = await signInToApi(request, 'finance.two');
  const admin = await signInToApi(request, 'admin');
  const { id, number } = await submitExpense(engineer, '820.00');
  expect((await approve(manager, id)).ok()).toBe(true);

  const { decisionStepId } = await readExpense(one, id);
  const decide = (person: typeof one) =>
    person.post(`/approvals/${decisionStepId}/decision`, { decision: 'APPROVE', comment: null });
  const decisions = await Promise.all([decide(one), decide(two), decide(one), decide(two)]);
  expect(decisions.filter((response) => response.ok())).toHaveLength(1);

  expect((await readExpense(engineer, id)).status).toBe('APPROVED');
  const { items } = (await (await one.get(`/payments?search=${number}`)).json()) as {
    items: { id: string }[];
  };
  expect(items).toHaveLength(1);
  // Whoever approved the expense is refused, and the other two race for it.
  const authorize = (person: typeof one) => person.post(`/payments/${items[0]?.id}/authorize`);
  const releases = await Promise.all([authorize(one), authorize(two), authorize(admin)]);
  expect(releases.map((response) => response.status()).sort()).toEqual([204, 409, 409]);
});
