import { randomUUID } from 'node:crypto';
import { companyToday, type ExpenseDetail } from '@finance/shared';
import request from 'supertest';
import { expect } from 'vitest';
import type { Role } from '../src/generated/prisma/client.js';
import { createUser, TEST_PASSWORD, type TestApp } from './test-app.js';

type Method = 'get' | 'post' | 'put' | 'delete';

/** Creates a user and returns a function that calls the API as that user. */
export async function signInTo(test: TestApp, overrides: { role?: Role; managerId?: string } = {}) {
  const user = await createUser(test.prisma, overrides);
  const response = await request(test.server)
    .post('/api/auth/login')
    .send({ email: user.email, password: TEST_PASSWORD });
  const { accessToken } = response.body as { accessToken: string };
  const call = (method: Method, path: string) =>
    request(test.server)[method](`/api${path}`).set('Authorization', `Bearer ${accessToken}`);
  return { user, call };
}

export type Person = Awaited<ReturnType<typeof signInTo>>;

/** Each test uses its own category, so rules from one test never affect another. */
export const createCategoryIn = (test: TestApp) =>
  test.prisma.expenseCategory.create({ data: { name: randomUUID() } });

export const expenseInput = (categoryId: string, overrides: Record<string, unknown> = {}) => ({
  categoryId,
  merchant: `Shop ${randomUUID()}`,
  invoiceNumber: null,
  amount: '100.00',
  expenseDate: companyToday(),
  description: 'Team supplies',
  ...overrides,
});

export async function createDraft(
  person: Person,
  categoryId: string,
  overrides: Record<string, unknown> = {},
): Promise<ExpenseDetail> {
  const response = await person.call('post', '/expenses').send(expenseInput(categoryId, overrides));
  expect(response.status).toBe(201);
  return response.body as ExpenseDetail;
}

export const submit = (person: Person, id: string) => person.call('post', `/expenses/${id}/submit`);
