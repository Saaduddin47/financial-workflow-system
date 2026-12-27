import { randomUUID } from 'node:crypto';
import { companyToday, type InvoiceDetail, type Vendor } from '@finance/shared';
import { expect } from 'vitest';
import {
  createCategoryIn,
  createDraft,
  decide,
  type Person,
  signInTo,
  submit,
} from './people-helpers.js';
import type { TestApp } from './test-app.js';

/** A department of its own for each test, with a director, a manager and one employee. */
async function createTeamIn(test: TestApp) {
  const key = randomUUID();
  const { id, name } = await test.prisma.department.create({
    data: { name: `Team ${key}`, code: key.slice(0, 18).toUpperCase() },
  });
  const director = await signInTo(test, { role: 'MANAGER' });
  const manager = await signInTo(test, { role: 'MANAGER', managerId: director.user.id });
  const employee = await signInTo(test, { managerId: manager.user.id });
  await test.prisma.user.updateMany({
    where: { id: { in: [manager.user.id, employee.user.id] } },
    data: { departmentId: id },
  });
  return { id, name, director, manager, employee };
}

export type Team = Awaited<ReturnType<typeof createTeamIn>>;

/** Spending is entered by the clerk and dated today. */
export function moneyHelpers(test: TestApp, clerk: Person) {
  async function claim(team: Team, amount: string, overrides: Record<string, unknown> = {}) {
    const category = await createCategoryIn(test);
    const { id } = await createDraft(team.employee, category.id, { amount, ...overrides });
    expect((await submit(team.employee, id)).status).toBe(200);
    return { id, category };
  }

  async function approvedClaim(
    team: Team,
    amount: string,
    overrides: Record<string, unknown> = {},
  ) {
    const created = await claim(team, amount, overrides);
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
      invoiceDate: companyToday(),
      dueDate: companyToday(),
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

  return { createTeam: () => createTeamIn(test), claim, approvedClaim, createInvoice };
}
