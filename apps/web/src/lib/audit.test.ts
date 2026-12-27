import type { AuditItem } from '@finance/shared';
import { describe, expect, it } from 'vitest';
import { actionLabel, auditChanges, auditSubject } from './audit';

const entry = (values: Partial<AuditItem>): AuditItem => ({
  id: '1',
  createdAt: '2026-12-27T10:00:00.000Z',
  actor: null,
  action: 'expense.updated',
  entityType: 'Expense',
  entityId: null,
  reference: null,
  before: null,
  after: null,
  names: {},
  ipAddress: null,
  isPrivate: false,
  ...values,
});

describe('audit entries', () => {
  it('have readable names, including actions added later', () => {
    expect(actionLabel('auth.login_failed')).toBe('Sign-in failed');
    expect(actionLabel('payment.authorization_cancelled')).toBe('Payment authorization cancelled');
  });

  it('show only what an update changed, with names instead of ids', () => {
    const item = entry({
      before: { amount: '50000.00', warnAt: 80, departmentId: 'a', isActive: true },
      after: { amount: '30000.00', warnAt: 80, departmentId: 'b', isActive: true },
      names: { a: 'Sales', b: 'Engineering' },
    });
    expect(auditChanges(item)).toEqual([
      { label: 'Amount', before: '₹50,000.00', after: '₹30,000.00' },
      { label: 'Department', before: 'Sales', after: 'Engineering' },
    ]);
  });

  it('list what was recorded about something new, without ids, fingerprints or empty fields', () => {
    const item = entry({
      after: {
        number: 'EXP-000003',
        merchant: 'IBM',
        expenseDate: '2026-12-27',
        invoiceNumber: null,
        documents: ['a'.repeat(64)],
        approverId: 'someone-unknown',
      },
    });
    expect(auditSubject(item)).toBe('EXP-000003');
    expect(auditChanges(item)).toEqual([
      { label: 'Reference', before: null, after: 'EXP-000003' },
      { label: 'Merchant', before: null, after: 'IBM' },
      { label: 'Expense date', before: null, after: '27 Dec 2026' },
    ]);
  });
});
