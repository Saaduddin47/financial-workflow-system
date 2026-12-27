import { formatPeriod, periodRange, shiftPeriod } from '@finance/shared';
import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { budgetState, percentOf } from './spending.js';

const decimal = (value: string) => new Prisma.Decimal(value);
const day = (text: string) => new Date(`${text}T00:00:00Z`);

describe('budgetState', () => {
  const budget = { amount: decimal('1000'), warnAt: 80 };

  it.each([
    ['0', 'OK'],
    ['799.99', 'OK'],
    ['800', 'WARNING'],
    ['999.99', 'WARNING'],
    ['1000', 'FULL'],
    ['1500', 'FULL'],
  ] as const)('with %s of 1000 used is %s', (used, state) => {
    expect(budgetState(decimal(used), budget)).toBe(state);
  });
});

describe('percentOf', () => {
  it('rounds down, so a threshold never looks reached too early', () => {
    expect(percentOf(decimal('799.99'), decimal('1000'))).toBe(79);
    expect(percentOf(decimal('1255'), decimal('1000'))).toBe(125);
  });

  it('is 0 when there is no budget to compare with', () => {
    expect(percentOf(decimal('10'), decimal('0'))).toBe(0);
  });
});

describe('periods', () => {
  it.each([
    ['MONTH', '2026-12-31', '2026-12-01', '2027-01-01', 'December 2026'],
    ['QUARTER', '2026-05-10', '2026-04-01', '2026-07-01', 'April to June 2026'],
    ['YEAR', '2026-05-10', '2026-01-01', '2027-01-01', '2026'],
  ] as const)('finds and names the %s containing %s', (period, date, start, end, name) => {
    expect(periodRange(day(date), period)).toEqual({ start: day(start), end: day(end) });
    expect(formatPeriod(date, period)).toBe(name);
  });

  it('steps forwards and backwards across years', () => {
    expect(shiftPeriod('2026-12-31', 'MONTH', 1)).toBe('2027-01-01');
    expect(shiftPeriod('2026-01-31', 'MONTH', -1)).toBe('2025-12-01');
    expect(shiftPeriod('2026-11-15', 'QUARTER', 1)).toBe('2027-01-01');
    expect(shiftPeriod('2026-11-15', 'YEAR', -1)).toBe('2025-01-01');
  });
});
