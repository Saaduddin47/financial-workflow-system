import { z } from 'zod';
import {
  companyToday,
  POLICY_PERIODS,
  type PolicyPeriod,
  positiveAmountSchema,
} from './expenses.js';

/** WARNING starts at the budget's own percentage. FULL means everything is used, or more. */
export const BUDGET_STATES = ['OK', 'WARNING', 'FULL'] as const;

const budgetDateSchema = z.iso
  .date('Enter a valid date')
  .refine((date) => date >= '2000-01-01' && date < '2100-01-01', 'Enter a valid date');

export const budgetQuerySchema = z.object({
  period: z.enum(POLICY_PERIODS).default('MONTH'),
  /** Any day in the period. */
  date: budgetDateSchema.default(() => companyToday()),
});

export const budgetInputSchema = z.object({
  departmentId: z.uuid('Choose a department'),
  period: z.enum(POLICY_PERIODS),
  /** Any day in the period. */
  date: budgetDateSchema,
  amount: positiveAmountSchema,
  warnAt: z.coerce
    .number('Enter a percentage')
    .int('Enter a whole number')
    .min(1, 'Enter 1 to 99')
    .max(99, 'Enter 1 to 99'),
  /** Also fills the later periods of the same year that have no budget yet. */
  repeat: z.boolean(),
});

export type BudgetState = (typeof BUDGET_STATES)[number];
export type BudgetQuery = z.infer<typeof budgetQuerySchema>;
export type BudgetInput = z.infer<typeof budgetInputSchema>;

/** The three amounts never overlap. */
export interface Spending {
  paid: string;
  /** Approved but not paid yet. */
  approved: string;
  /** Still with reviewers, so it does not count towards the budget. */
  inReview: string;
}

export interface Budget {
  id: string;
  amount: string;
  warnAt: number;
  /** Paid and approved, as a whole percentage of the amount. Can be more than 100. */
  percentUsed: number;
  state: BudgetState;
}

export interface DepartmentBudget {
  department: { id: string; name: string; isActive: boolean };
  budget: Budget | null;
  spending: Spending;
}

export interface BudgetOverview {
  period: PolicyPeriod;
  /** The first day of the period. */
  start: string;
  /** Departments that have a budget, added together. */
  total: Omit<Budget, 'id' | 'warnAt' | 'state'> & Spending;
  /** Paid and approved by departments without a budget. */
  withoutBudget: string;
  departments: DepartmentBudget[];
}

export interface DepartmentSummary extends DepartmentBudget {
  period: PolicyPeriod;
  start: string;
  /** Paid and approved, largest first. */
  byCategory: { name: string; amount: string }[];
  /** Every month of the calendar year, with its monthly budget if there is one. */
  months: { start: string; spent: string; budget: string | null }[];
}

/** What approving one expense or invoice would do to a budget. */
export interface BudgetImpact {
  period: PolicyPeriod;
  start: string;
  amount: string;
  percentBefore: number;
  percentAfter: number;
  stateAfter: BudgetState;
}
