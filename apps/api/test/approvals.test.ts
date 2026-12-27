import type { ApprovalItem, ExpenseDetail, NotificationList, Page } from '@finance/shared';
import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApprovalFlow } from '../src/approvals/approval-flow.js';
import type { Role } from '../src/generated/prisma/client.js';
import { getEnv } from '../src/config/env.js';
import { EmailSender } from '../src/notifications/email-sender.js';
import { WorkerModule } from '../src/worker/worker.module.js';
import {
  createCategoryIn,
  createDraft,
  expenseInput,
  type Person,
  signInTo,
  submit,
} from './people-helpers.js';
import { createTestApp, type TestApp } from './test-app.js';

let test: TestApp;
let director: Person;
let manager: Person;
let employee: Person;
let finance: Person;
let admin: Person;

const signIn = (overrides: { role?: Role; managerId?: string } = {}) => signInTo(test, overrides);

beforeAll(async () => {
  test = await createTestApp();
  director = await signIn({ role: 'MANAGER' });
  manager = await signIn({ role: 'MANAGER', managerId: director.user.id });
  employee = await signIn({ managerId: manager.user.id });
  finance = await signIn({ role: 'FINANCE' });
  admin = await signIn({ role: 'ADMIN' });
});

afterAll(async () => {
  await test.app.close();
});

async function open(person: Person, id: string): Promise<ExpenseDetail> {
  const response = await person.call('get', `/expenses/${id}`);
  expect(response.status).toBe(200);
  return response.body as ExpenseDetail;
}

async function submitNew(person: Person, amount = '100'): Promise<string> {
  const category = await createCategoryIn(test);
  const { id } = await createDraft(person, category.id, { amount });
  expect((await submit(person, id)).status).toBe(200);
  return id;
}

const decideStep = (person: Person, stepId: string, decision: string, comment: string | null) =>
  person.call('post', `/approvals/${stepId}/decision`).send({ decision, comment });

/** Decides the way the app does: with the step shown to this person. */
async function decide(
  person: Person,
  id: string,
  decision = 'APPROVE',
  comment: string | null = null,
) {
  const { decisionStepId } = await open(person, id);
  expect(decisionStepId).not.toBeNull();
  const response = await decideStep(person, decisionStepId ?? '', decision, comment);
  expect(response.status).toBe(204);
}

const canDecide = async (person: Person, id: string) =>
  (await open(person, id)).decisionStepId !== null;

const pendingStep = (expenseId: string) =>
  test.prisma.approvalStep.findFirstOrThrow({ where: { expenseId, status: 'PENDING' } });

/** Moves the open step's deadline into the past, then runs the background job. */
async function missDeadline(expenseId: string) {
  const { id } = await pendingStep(expenseId);
  await test.prisma.approvalStep.update({ where: { id }, data: { dueAt: new Date(0) } });
  await test.app.get(ApprovalFlow).escalateOverdue();
}

async function notificationsAbout(person: Person, expenseId: string) {
  const { items } = (await person.call('get', '/notifications')).body as NotificationList;
  return items.filter((item) => item.expenseId === expenseId);
}

describe('approval steps', () => {
  it('goes to the manager, then finance, and tells the employee', async () => {
    const id = await submitNew(employee);
    expect(await canDecide(finance, id)).toBe(false);
    expect(await canDecide(director, id)).toBe(false);
    expect(await notificationsAbout(manager, id)).toMatchObject([
      { type: 'APPROVAL_NEEDED', read: false },
    ]);

    const inbox = (await manager.call('get', '/approvals')).body as Page<ApprovalItem>;
    expect(inbox.items.map((item) => item.expense.id)).toContain(id);

    await decide(manager, id);
    expect(await notificationsAbout(manager, id)).toMatchObject([{ read: true }]);
    expect((await open(employee, id)).status).toBe('SUBMITTED');
    await decide(finance, id, 'APPROVE', 'Matches the receipt');

    const approved = await open(employee, id);
    expect(approved.status).toBe('APPROVED');
    expect(approved.approvalSteps).toMatchObject([
      { level: 'MANAGER', status: 'APPROVED' },
      { level: 'FINANCE', status: 'APPROVED', comment: 'Matches the receipt' },
    ]);
    expect(await notificationsAbout(employee, id)).toMatchObject([{ type: 'EXPENSE_APPROVED' }]);
    expect((await employee.call('post', `/expenses/${id}/withdraw`)).status).toBe(409);
  });

  it('adds a senior manager from the threshold upwards', async () => {
    const below = await open(employee, await submitNew(employee, '24999.99'));
    const above = await open(employee, await submitNew(employee, '25000'));
    expect(below.approvalSteps.map((step) => step.level)).toEqual(['MANAGER', 'FINANCE']);
    expect(above.approvalSteps.map((step) => step.level)).toEqual([
      'MANAGER',
      'SENIOR_MANAGER',
      'FINANCE',
    ]);
    await decide(manager, above.id);
    await decide(director, above.id);
    await decide(finance, above.id);
    expect((await open(employee, above.id)).status).toBe('APPROVED');
  });

  it('never lets anyone review their own expense', async () => {
    const own = await submitNew(manager);
    expect(await canDecide(manager, own)).toBe(false);
    const step = await pendingStep(own);
    expect((await decideStep(manager, step.id, 'APPROVE', null)).status).toBe(409);
    await decide(director, own);

    const accountant = await signIn({ role: 'FINANCE', managerId: director.user.id });
    const claim = await submitNew(accountant);
    await decide(director, claim);
    expect(await canDecide(accountant, claim)).toBe(false);
    await decide(finance, claim);
  });

  it('asks an administrator when there is no manager', async () => {
    const id = await submitNew(director);
    expect((await open(director, id)).approvalSteps[0]).toMatchObject({ group: 'ADMIN' });
    await decide(admin, id);
    await decide(finance, id);
  });

  it('is closed to employees and other managers', async () => {
    const id = await submitNew(employee);
    const { id: stepId } = await pendingStep(id);
    const stranger = await signIn({ role: 'MANAGER' });
    expect((await employee.call('get', '/approvals')).status).toBe(403);
    expect((await decideStep(employee, stepId, 'APPROVE', null)).status).toBe(403);
    expect((await decideStep(stranger, stepId, 'APPROVE', null)).status).toBe(409);
  });
});

describe('rejecting and asking for information', () => {
  it('requires a reason, and stops at a rejection', async () => {
    const id = await submitNew(employee);
    const { id: stepId } = await pendingStep(id);
    expect((await decideStep(manager, stepId, 'REJECT', null)).status).toBe(400);
    await decide(manager, id, 'REJECT', 'Personal purchase');

    const rejected = await open(employee, id);
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.approvalSteps).toMatchObject([
      { status: 'REJECTED', comment: 'Personal purchase' },
      { status: 'CANCELLED' },
    ]);
    expect((await submit(employee, id)).status).toBe(409);
  });

  it('lets the employee correct the expense and starts the review again', async () => {
    const id = await submitNew(employee);
    await decide(manager, id);
    const oldStep = await pendingStep(id);
    await decide(finance, id, 'REQUEST_INFO', 'Which project was this for?');

    const returned = await open(employee, id);
    expect(returned.status).toBe('INFO_REQUESTED');
    const edit = await employee
      .call('put', `/expenses/${id}`)
      .send(expenseInput(returned.category.id, { amount: '120' }));
    expect(edit.status).toBe(200);
    expect((await employee.call('delete', `/expenses/${id}`)).status).toBe(409);
    const again = await employee
      .call('post', `/expenses/${id}/submit`)
      .send({ note: 'The Pune rollout' });
    expect(again.body).toMatchObject({ status: 'SUBMITTED', submissionNote: 'The Pune rollout' });

    // A page left open from the first round must not approve the changed amount.
    expect((await decideStep(finance, oldStep.id, 'APPROVE', null)).status).toBe(409);
    await decide(manager, id);
    await decide(finance, id);
    const steps = (await open(employee, id)).approvalSteps;
    expect(steps.map((step) => step.round)).toEqual([1, 1, 2, 2]);
  });
});

describe('two actions at the same moment', () => {
  it('accepts only one of two finance decisions', async () => {
    const colleague = await signIn({ role: 'FINANCE' });
    const id = await submitNew(employee);
    await decide(manager, id);
    const { id: stepId } = await pendingStep(id);
    const results = await Promise.all([
      decideStep(finance, stepId, 'APPROVE', null),
      decideStep(colleague, stepId, 'REJECT', 'Missing details'),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([204, 409]);
  });

  it('keeps the expense consistent when it is withdrawn during approval', async () => {
    const id = await submitNew(employee);
    const { id: stepId } = await pendingStep(id);
    const [withdrawn] = await Promise.all([
      employee.call('post', `/expenses/${id}/withdraw`),
      decideStep(manager, stepId, 'APPROVE', null),
    ]);
    expect(withdrawn.status).toBe(200);
    expect((await open(employee, id)).status).toBe('DRAFT');
    const live = await test.prisma.approvalStep.count({
      where: { expenseId: id, OR: [{ status: 'PENDING' }, { superseded: false }] },
    });
    expect(live).toBe(0);
  });
});

describe('escalation', () => {
  it('moves an overdue step up the line and does not ask the same person twice', async () => {
    const id = await submitNew(employee, '30000');
    await missDeadline(id);
    expect(await canDecide(manager, id)).toBe(false);
    expect(await notificationsAbout(director, id)).toHaveLength(1);
    await decide(director, id);
    expect((await open(employee, id)).approvalSteps).toMatchObject([
      { status: 'APPROVED', escalated: true },
      { status: 'SKIPPED' },
      { status: 'PENDING', level: 'FINANCE' },
    ]);
  });

  it('opens an overdue finance step to administrators as well', async () => {
    const id = await submitNew(employee);
    await decide(manager, id);
    expect(await canDecide(admin, id)).toBe(false);
    await missDeadline(id);
    expect(await canDecide(finance, id)).toBe(true);
    await decide(admin, id);
    expect((await open(employee, id)).status).toBe('APPROVED');
  });

  it('escalates once when two workers run together, and leaves steps that are on time', async () => {
    const onTime = await submitNew(employee);
    const late = await submitNew(employee);
    const { id } = await pendingStep(late);
    await test.prisma.approvalStep.update({ where: { id }, data: { dueAt: new Date(0) } });
    const flow = test.app.get(ApprovalFlow);
    await Promise.all([flow.escalateOverdue(), flow.escalateOverdue()]);
    const entries = await test.prisma.auditLog.count({
      where: { entityId: late, action: 'expense.step_escalated' },
    });
    expect(entries).toBe(1);
    expect((await pendingStep(onTime)).approverId).toBe(manager.user.id);
  });
});

describe('approval rules', () => {
  const rule = { minAmount: '25000', dueHours: 48, isActive: true };

  it('can be changed only by administrators, and always keep finance', async () => {
    const path = '/approval-rules/SENIOR_MANAGER';
    expect((await manager.call('put', path).send(rule)).status).toBe(403);
    expect((await admin.call('put', path).send(rule)).body).toMatchObject({
      minAmount: '25000.00',
    });
    const off = await admin
      .call('put', '/approval-rules/FINANCE')
      .send({ minAmount: '0', dueHours: 72, isActive: false });
    expect(off.status).toBe(400);
    expect((await admin.call('put', '/approval-rules/OTHER').send(rule)).status).toBe(400);
  });
});

describe('notifications', () => {
  it('emails each notification once, even with two workers', async () => {
    // Other tests leave notifications behind, and this one only needs its own.
    await test.prisma.notification.updateMany({
      where: { emailedAt: null },
      data: { emailedAt: new Date() },
    });
    const boss = await signIn({ role: 'MANAGER' });
    const report = await signIn({ managerId: boss.user.id });
    await submitNew(report);
    const sender = test.app.get(EmailSender);
    await Promise.all([sender.sendPending(), sender.sendPending()]);
    await sender.sendPending();

    const port = process.env.MAILPIT_UI_PORT ?? '8025';
    const query = encodeURIComponent(`to:${boss.user.email}`);
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/search?query=${query}`);
    const { messages } = (await response.json()) as { messages: { Subject: string }[] };
    expect(messages).toHaveLength(1);
    expect(messages[0]?.Subject).toMatch(/^EXP-\d+ needs your approval$/);
  });

  it('cannot be read or cleared by someone else', async () => {
    const id = await submitNew(employee);
    const [notification] = await notificationsAbout(manager, id);
    await director.call('post', `/notifications/${notification?.id}/read`);
    expect(await notificationsAbout(manager, id)).toMatchObject([{ read: false }]);
    await manager.call('post', `/notifications/${notification?.id}/read`);
    expect(await notificationsAbout(manager, id)).toMatchObject([{ read: true }]);
  });
});

describe('background worker', () => {
  it('starts and runs both jobs on its own', async () => {
    const id = await submitNew(employee);
    const step = await pendingStep(id);
    await test.prisma.approvalStep.update({
      where: { id: step.id },
      data: { dueAt: new Date(0) },
    });
    // With an old timetable in Redis, the first run could be up to a minute away.
    const redis = new Redis(getEnv().REDIS_URL);
    await redis.flushdb();
    await redis.quit();

    const worker = await NestFactory.createApplicationContext(WorkerModule, { logger: ['error'] });
    try {
      const waitFor = { timeout: 15_000, interval: 200 };
      await expect.poll(() => canDecide(director, id), waitFor).toBe(true);
      const unsent = () =>
        test.prisma.notification.count({
          where: { expenseId: id, userId: manager.user.id, emailedAt: null },
        });
      await expect.poll(unsent, waitFor).toBe(0);
    } finally {
      await worker.close();
    }
  }, 40_000);
});
