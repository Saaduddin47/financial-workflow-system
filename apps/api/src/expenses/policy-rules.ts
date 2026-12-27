import { formatMoney, type PolicyEffect, type PolicyPeriod } from '@finance/shared';
import { type PolicyRule, Prisma } from '../generated/prisma/client.js';

const DAY_MS = 86_400_000;
const PERIOD_MONTHS: Record<PolicyPeriod, number> = { MONTH: 1, QUARTER: 3, YEAR: 12 };
const PERIOD_NAMES: Record<PolicyPeriod, string> = {
  MONTH: 'monthly',
  QUARTER: 'quarterly',
  YEAR: 'yearly',
};

export interface PolicyFacts {
  amount: Prisma.Decimal;
  /** Dates are midnight UTC, the way the database driver returns date columns. */
  expenseDate: Date;
  today: Date;
  documentCount: number;
  /** Already submitted in the rule's period, by rule id. Leaves out the expense being checked. */
  spentByRule: ReadonlyMap<string, Prisma.Decimal>;
}

export interface Finding {
  effect: PolicyEffect;
  message: string;
  relatedExpenseId?: string;
}

/** Checks rules that already match the expense's category and the submitter's role. */
export function evaluateRules(rules: PolicyRule[], facts: PolicyFacts): Finding[] {
  return rules.flatMap((rule) => {
    const problem = findProblem(rule, facts);
    return problem ? [{ effect: rule.effect, message: `${rule.name}: ${problem}` }] : [];
  });
}

function findProblem(rule: PolicyRule, facts: PolicyFacts): string | null {
  switch (rule.type) {
    case 'MAX_AMOUNT':
      return rule.amount && facts.amount.gt(rule.amount)
        ? `the limit for one expense is ${money(rule.amount)}`
        : null;
    case 'PERIOD_LIMIT': {
      if (!rule.amount || !rule.period) return null;
      const spent = facts.spentByRule.get(rule.id) ?? new Prisma.Decimal(0);
      return spent.add(facts.amount).gt(rule.amount)
        ? `this goes over the ${PERIOD_NAMES[rule.period]} limit of ${money(rule.amount)}, with ${money(spent)} already submitted`
        : null;
    }
    case 'RECEIPT_REQUIRED':
      if (facts.documentCount > 0 || (rule.amount && facts.amount.lt(rule.amount))) return null;
      return rule.amount
        ? `attach a receipt for expenses of ${money(rule.amount)} or more`
        : 'attach a receipt';
    case 'MAX_AGE_DAYS': {
      const age = (facts.today.getTime() - facts.expenseDate.getTime()) / DAY_MS;
      return rule.days !== null && age > rule.days
        ? `expenses must be submitted within ${rule.days} days`
        : null;
    }
  }
}

/** The calendar month, quarter or year containing a date. The end is exclusive. */
export function periodRange(date: Date, period: PolicyPeriod): { start: Date; end: Date } {
  const months = PERIOD_MONTHS[period];
  const first = Math.floor(date.getUTCMonth() / months) * months;
  const year = date.getUTCFullYear();
  return {
    start: new Date(Date.UTC(year, first, 1)),
    end: new Date(Date.UTC(year, first + months, 1)),
  };
}

function money(amount: Prisma.Decimal): string {
  return formatMoney(amount.toFixed(2));
}
