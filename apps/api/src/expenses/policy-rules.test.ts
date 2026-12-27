import { describe, expect, it } from 'vitest';
import { type PolicyRule, Prisma } from '../generated/prisma/client.js';
import { invoiceKey } from './expense-checks.js';
import { evaluateRules, periodRange, type PolicyFacts } from './policy-rules.js';

const day = (text: string) => new Date(`${text}T00:00:00Z`);
const decimal = (value: string) => new Prisma.Decimal(value);

function rule(overrides: Partial<PolicyRule>): PolicyRule {
  return {
    id: 'rule',
    name: 'Rule',
    type: 'MAX_AMOUNT',
    effect: 'BLOCK',
    categoryId: null,
    role: null,
    amount: null,
    period: null,
    days: null,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function broken(overrides: Partial<PolicyRule>, facts: Partial<PolicyFacts>): boolean {
  const findings = evaluateRules([rule(overrides)], {
    amount: decimal('100'),
    expenseDate: day('2026-06-15'),
    today: day('2026-06-15'),
    documentCount: 0,
    spentByRule: new Map(),
    ...facts,
  });
  return findings.length > 0;
}

describe('policy rules', () => {
  it('allows an amount equal to the limit and rejects one paisa more', () => {
    const limit = { type: 'MAX_AMOUNT', amount: decimal('100') } as const;
    expect(broken(limit, { amount: decimal('100.00') })).toBe(false);
    expect(broken(limit, { amount: decimal('100.01') })).toBe(true);
  });

  it('adds earlier spending to a period limit without rounding errors', () => {
    const limit = { type: 'PERIOD_LIMIT', period: 'MONTH', amount: decimal('0.30') } as const;
    const spentByRule = new Map([['rule', decimal('0.10')]]);
    expect(broken(limit, { amount: decimal('0.20'), spentByRule })).toBe(false);
    expect(broken(limit, { amount: decimal('0.21'), spentByRule })).toBe(true);
  });

  it('asks for a receipt from the given amount upwards', () => {
    const receipt = { type: 'RECEIPT_REQUIRED', amount: decimal('500') } as const;
    expect(broken(receipt, { amount: decimal('499.99') })).toBe(false);
    expect(broken(receipt, { amount: decimal('500') })).toBe(true);
    expect(broken(receipt, { amount: decimal('500'), documentCount: 1 })).toBe(false);
    expect(broken({ type: 'RECEIPT_REQUIRED' }, { amount: decimal('1') })).toBe(true);
  });

  it('counts the age of an expense in whole days', () => {
    const age = { type: 'MAX_AGE_DAYS', days: 30 } as const;
    expect(broken(age, { expenseDate: day('2026-05-16') })).toBe(false);
    expect(broken(age, { expenseDate: day('2026-05-15') })).toBe(true);
  });
});

describe('periodRange', () => {
  it.each([
    ['MONTH', '2026-12-31', '2026-12-01', '2027-01-01'],
    ['QUARTER', '2026-05-10', '2026-04-01', '2026-07-01'],
    ['YEAR', '2026-05-10', '2026-01-01', '2027-01-01'],
  ] as const)('finds the %s containing %s', (period, date, start, end) => {
    expect(periodRange(day(date), period)).toEqual({ start: day(start), end: day(end) });
  });
});

describe('invoiceKey', () => {
  it('ignores case, spaces and punctuation', () => {
    expect(invoiceKey('Acme Ltd.', 'INV-001/26')).toBe(invoiceKey('ACME LTD', 'inv 001 26'));
  });

  it('is empty when there is no usable invoice number', () => {
    expect(invoiceKey('Acme', null)).toBeNull();
    expect(invoiceKey('Acme', '--')).toBeNull();
  });
});
