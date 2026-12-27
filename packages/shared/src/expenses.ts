import { z } from 'zod';
import type { ApprovalStep } from './approvals.js';
import type { BudgetImpact } from './budgets.js';
import type { PaymentInfo, PaymentStatus } from './finance.js';
import { type Role, roleSchema } from './roles.js';

/** Decides what "today" means, whatever time zone the server or browser uses. */
export const COMPANY_TIME_ZONE = 'Asia/Kolkata';

export const EXPENSE_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'INFO_REQUESTED',
  'APPROVED',
  'REJECTED',
] as const;
/** The owner can change an expense only in these states. */
export const EDITABLE_STATUSES: readonly ExpenseStatus[] = ['DRAFT', 'INFO_REQUESTED'];
export const POLICY_RULE_TYPES = [
  'MAX_AMOUNT',
  'PERIOD_LIMIT',
  'RECEIPT_REQUIRED',
  'MAX_AGE_DAYS',
] as const;
export const POLICY_EFFECTS = ['BLOCK', 'FLAG'] as const;
export const POLICY_PERIODS = ['MONTH', 'QUARTER', 'YEAR'] as const;

export const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENTS_PER_EXPENSE = 10;

/** Today's date in the company's time zone, as YYYY-MM-DD. */
export function companyToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPANY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const moneyFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

/** For display only. Amounts travel as text so they never lose precision. */
export function formatMoney(amount: string): string {
  return moneyFormat.format(Number(amount));
}

export const amountTextSchema = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, 'Enter an amount such as 1250 or 1250.50');
export const positiveAmountSchema = amountTextSchema.refine(
  (value) => Number(value) > 0,
  'Enter an amount above zero',
);
export const pastDateSchema = z.iso
  .date('Enter a valid date')
  .refine((value) => value >= '2000-01-01', 'Enter a valid date')
  .refine((value) => value <= companyToday(), 'The date cannot be in the future');

export const expenseInputSchema = z.object({
  categoryId: z.uuid('Choose a category'),
  merchant: z.string().trim().min(2, 'Enter at least 2 characters').max(120),
  invoiceNumber: z.string().trim().min(1).max(60).nullable(),
  amount: positiveAmountSchema,
  expenseDate: pastDateSchema,
  description: z.string().trim().min(5, 'Say briefly what this was for').max(1000),
});

/** The note answers a reviewer's question. The body may be left out entirely. */
export const submitExpenseSchema = z
  .object({ note: z.string().trim().min(1).max(500).nullable() })
  .default({ note: null });

export const expenseQuerySchema = z.object({
  /** "others" lists submitted expenses the viewer is allowed to see, without their own. */
  scope: z.enum(['mine', 'others']).default('mine'),
  search: z.string().trim().max(100).optional(),
  status: z.enum(EXPENSE_STATUSES).optional(),
  /** Only approved expenses have a payment. */
  paymentStatus: z.enum(['READY', 'AUTHORIZED', 'PAID']).optional(),
  categoryId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters').max(60),
  isActive: z.boolean(),
});

const ruleFields = {
  name: z.string().trim().min(3, 'Enter at least 3 characters').max(120),
  effect: z.enum(POLICY_EFFECTS),
  categoryId: z.uuid().nullable(),
  role: roleSchema.nullable(),
  isActive: z.boolean(),
};

export const policyRuleInputSchema = z.discriminatedUnion('type', [
  z.object({ ...ruleFields, type: z.literal('MAX_AMOUNT'), amount: positiveAmountSchema }),
  z.object({
    ...ruleFields,
    type: z.literal('PERIOD_LIMIT'),
    amount: positiveAmountSchema,
    period: z.enum(POLICY_PERIODS),
  }),
  /** Without an amount, every matching expense needs a document. */
  z.object({
    ...ruleFields,
    type: z.literal('RECEIPT_REQUIRED'),
    amount: positiveAmountSchema.nullable(),
  }),
  z.object({
    ...ruleFields,
    type: z.literal('MAX_AGE_DAYS'),
    days: z.coerce.number().int().min(1, 'Enter at least 1 day').max(730),
  }),
]);

export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];
export type PolicyRuleType = (typeof POLICY_RULE_TYPES)[number];
export type PolicyEffect = (typeof POLICY_EFFECTS)[number];
export type PolicyPeriod = (typeof POLICY_PERIODS)[number];
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export type ExpenseInput = z.infer<typeof expenseInputSchema>;
export type SubmitExpenseInput = z.infer<typeof submitExpenseSchema>;
export type ExpenseQuery = z.infer<typeof expenseQuerySchema>;
export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type PolicyRuleInput = z.infer<typeof policyRuleInputSchema>;

export interface ExpenseCategory {
  id: string;
  name: string;
  isActive: boolean;
}

export interface PolicyRule {
  id: string;
  name: string;
  type: PolicyRuleType;
  effect: PolicyEffect;
  category: { id: string; name: string } | null;
  role: Role | null;
  amount: string | null;
  period: PolicyPeriod | null;
  days: number | null;
  isActive: boolean;
}

export interface ExpenseListItem {
  id: string;
  /** Readable reference such as EXP-000042. */
  number: string;
  merchant: string;
  amount: string;
  expenseDate: string;
  status: ExpenseStatus;
  /** Set once the expense is approved. */
  paymentStatus: PaymentStatus | null;
  submittedAt: string | null;
  category: { id: string; name: string };
  submitter: { id: string; fullName: string };
  documentCount: number;
  flagCount: number;
}

export interface ExpenseDocument {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
}

export interface ExpenseFinding {
  effect: PolicyEffect;
  message: string;
  /** Present only when the viewer may open the matching expense. */
  related: { id: string; number: string } | null;
}

export interface ExpenseDetail extends Omit<ExpenseListItem, 'documentCount' | 'flagCount'> {
  invoiceNumber: string | null;
  description: string;
  department: { id: string; name: string } | null;
  documents: ExpenseDocument[];
  /** Checked live while the owner can still edit. Fixed at submission otherwise. */
  findings: ExpenseFinding[];
  submissionNote: string | null;
  approvalSteps: ApprovalStep[];
  /** Set when the viewer is the one who should decide now. */
  decisionStepId: string | null;
  /** Filled in only for the person who should decide now. */
  budgetImpact: BudgetImpact[];
  payment: PaymentInfo | null;
  /** A vendor invoice for the same purchase. Shown to finance and administrators only. */
  matchedInvoice: { id: string; number: string } | null;
}

export interface ExpenseSummary {
  drafts: number;
  inReview: number;
  needsReply: number;
  /** Submitted expenses dated in the current month, except rejected ones. */
  monthTotal: string;
  monthByCategory: { name: string; amount: string }[];
}
