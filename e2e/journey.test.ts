import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { receipt, signIn } from './helpers';

test('an expense goes from a receipt to a paid reimbursement and a report', async ({ browser }) => {
  const merchant = `Vistara ${randomUUID().slice(0, 8)}`;
  const employee = await signIn(browser, 'engineer');
  let url = '';
  let number = '';

  await test.step('the employee submits an expense with a receipt', async () => {
    await employee.goto('/expenses?new=1');
    await employee.getByLabel('Amount (₹)').fill('26500');
    await employee.getByLabel('Category', { exact: true }).selectOption({ label: 'Travel' });
    await employee.getByLabel('Merchant').fill(merchant);
    await employee.getByLabel('What was it for?').fill('Flights to the Chennai office');
    await employee.getByRole('button', { name: 'Save and add receipts' }).click();
    await expect(employee.getByRole('heading', { level: 1 })).toHaveText(merchant);
    url = new URL(employee.url()).pathname;
    number = (await employee.getByText(/^EXP-\d{6}$/).textContent()) ?? '';

    await employee.locator('input[type="file"]').setInputFiles(receipt());
    await expect(employee.getByText('receipt.pdf')).toBeVisible();
    await employee.getByRole('button', { name: 'Submit expense' }).click();
    await expect(employee.getByText(`${number} was submitted`)).toBeVisible();
  });

  await test.step('the receipt opens in a new tab', async () => {
    const answered = employee.waitForResponse((response) => response.url().endsWith('/link'));
    await employee.getByRole('button', { name: /^receipt\.pdf/ }).click();
    const { url: link } = (await (await answered).json()) as { url: string };
    const file = await employee.request.get(link);
    expect(file.status()).toBe(200);
    expect(await file.text()).toContain('%PDF-1.4');
  });

  // More than ₹25,000, so a senior manager has to agree as well.
  for (const account of ['eng.manager', 'director', 'finance.one'] as const) {
    await test.step(`${account} approves`, async () => {
      const reviewer = await signIn(browser, account);
      await reviewer.getByRole('link', { name: /Approvals/ }).click();
      await reviewer.getByRole('link', { name: new RegExp(merchant) }).click();
      await reviewer.getByRole('button', { name: 'Approve', exact: true }).click();
      await expect(reviewer.getByText(`You approved ${number}`)).toBeVisible();
      await reviewer.context().close();
    });
  }

  await test.step('the finance approver cannot release the money', async () => {
    const approver = await signIn(browser, 'finance.one');
    await approver.goto(`/payments?search=${number}`);
    await expect(approver.getByText(/so a colleague authorizes it/)).toBeVisible();
    await expect(approver.getByRole('button', { name: 'Authorize', exact: true })).toHaveCount(0);
    await approver.context().close();
  });

  const finance = await signIn(browser, 'finance.two');
  await test.step('a colleague authorizes the payment and records it', async () => {
    await finance.goto(`/payments?search=${number}`);
    await finance.getByRole('button', { name: 'Authorize', exact: true }).click();
    await expect(finance.getByText(/^You authorized PAY-/)).toBeVisible();
    await finance.goto(`/payments?status=AUTHORIZED&search=${number}`);
    await finance.getByRole('button', { name: 'Record payment' }).click();
    await finance.getByLabel('Transaction reference').fill(`UTR-${randomUUID().slice(0, 12)}`);
    await finance.getByRole('button', { name: 'Save' }).click();
    await expect(finance.getByText(/was recorded as paid$/)).toBeVisible();
  });

  await test.step('the employee sees that the money was paid', async () => {
    await employee.goto(url);
    await expect(employee.getByRole('heading', { name: 'Your reimbursement' })).toBeVisible();
    await expect(employee.getByText('Paid', { exact: true }).first()).toBeVisible();
  });

  await test.step('finance exports the report', async () => {
    await finance.goto('/reports?type=reimbursements');
    await expect(finance.getByRole('cell', { name: number })).toBeVisible();
    expect((await exportAs(finance, 'PDF')).subarray(0, 5).toString()).toBe('%PDF-');
    // A spreadsheet is a zip file.
    expect((await exportAs(finance, 'Excel')).subarray(0, 2).toString()).toBe('PK');
  });

  await test.step('the audit trail tells the whole story', async () => {
    await finance.goto(url);
    await finance.getByRole('link', { name: 'History' }).click();
    const entries = finance.getByRole('listitem');
    await expect(entries.filter({ hasText: 'Expense submitted' })).toHaveCount(1);
    await expect(entries.filter({ hasText: 'Expense approved at one level' })).toHaveCount(3);
  });
});

async function exportAs(page: Page, format: 'PDF' | 'Excel'): Promise<Buffer> {
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: format, exact: true }).click();
  return readFile(await (await downloading).path());
}
