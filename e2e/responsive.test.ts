import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

const PAGES = [
  '/',
  '/expenses',
  '/reimbursements',
  '/approvals',
  '/budgets',
  '/invoices',
  '/payments',
  '/vendors',
  '/reports?type=reimbursements',
  '/audit',
  '/policies',
  '/people',
  '/departments',
  '/profile',
];

for (const [name, width] of [
  ['phone', 360],
  ['tablet', 768],
  ['laptop', 1280],
] as const) {
  test(`every page fits on a ${name}`, async ({ browser }) => {
    const page = await signIn(browser, 'admin');
    await page.setViewportSize({ width, height: 900 });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    await page.context().close();
  });
}

test('the menu works on a phone', async ({ browser }) => {
  const page = await signIn(browser, 'admin');
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole('button', { name: /menu/i }).click();
  await page.getByRole('link', { name: 'Reports' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reports');
  await page.context().close();
});
