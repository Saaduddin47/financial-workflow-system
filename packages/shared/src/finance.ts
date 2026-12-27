import { z } from 'zod';
import { emailSchema } from './auth.js';
import type { BudgetImpact } from './budgets.js';
import { type ExpenseStatus, pastDateSchema, positiveAmountSchema } from './expenses.js';
import { phoneSchema } from './people.js';

/** MATCHED means an employee already paid it, so it is settled through their expense. */
export const INVOICE_STATUSES = ['RECEIVED', 'VERIFIED', 'MATCHED', 'REJECTED'] as const;
export const PAYMENT_STATUSES = ['READY', 'AUTHORIZED', 'PAID'] as const;
export const PAYMENT_METHODS = ['BANK_TRANSFER', 'UPI', 'CHEQUE', 'CASH', 'OTHER'] as const;
export const PAYMENT_KINDS = ['EXPENSE', 'INVOICE'] as const;

const paging = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

const letterOrDigit = /[\p{L}\p{N}]/u;

export const vendorInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Enter at least 2 characters')
    .max(120)
    .regex(letterOrDigit, 'Enter a name'),
  taxId: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'Enter a valid 15-character GSTIN')
    .nullable(),
  email: emailSchema.nullable(),
  phone: phoneSchema,
  isActive: z.boolean(),
});

export const vendorQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  ...paging,
});

export const invoiceInputSchema = z
  .object({
    vendorId: z.uuid('Choose a vendor'),
    departmentId: z.uuid('Choose a department'),
    invoiceNumber: z
      .string()
      .trim()
      .min(1, 'Enter the invoice number')
      .max(60)
      .regex(letterOrDigit, 'Enter the invoice number'),
    amount: positiveAmountSchema,
    invoiceDate: pastDateSchema,
    dueDate: z.iso.date('Enter a valid date'),
    description: z.string().trim().min(5, 'Say briefly what this was for').max(1000),
  })
  .refine((invoice) => invoice.dueDate >= invoice.invoiceDate, {
    path: ['dueDate'],
    message: 'The due date cannot be before the invoice date',
  });

export const invoiceQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(INVOICE_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  vendorId: z.uuid().optional(),
  ...paging,
});

export const invoiceReviewSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('VERIFY') }),
  z.object({ decision: z.literal('MATCH'), expenseId: z.uuid('Choose an expense') }),
  z.object({
    decision: z.literal('REJECT'),
    comment: z.string().trim().min(5, 'Explain in at least 5 characters').max(500),
  }),
]);

export const paymentQuerySchema = z.object({
  status: z.enum(PAYMENT_STATUSES).default('READY'),
  kind: z.enum(PAYMENT_KINDS).optional(),
  search: z.string().trim().max(100).optional(),
  ...paging,
});

export const recordPaymentSchema = z.object({
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().min(3, 'Enter the transaction reference').max(80),
  paidOn: pastDateSchema,
});

export const reimbursementQuerySchema = z.object(paging);

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export type VendorInput = z.infer<typeof vendorInputSchema>;
export type VendorQuery = z.infer<typeof vendorQuerySchema>;
export type InvoiceInput = z.infer<typeof invoiceInputSchema>;
export type InvoiceQuery = z.infer<typeof invoiceQuerySchema>;
export type InvoiceReviewInput = z.infer<typeof invoiceReviewSchema>;
export type PaymentQuery = z.infer<typeof paymentQuerySchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type ReimbursementQuery = z.infer<typeof reimbursementQuerySchema>;

export interface Vendor {
  id: string;
  name: string;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
}

export interface VendorListItem extends Vendor {
  invoiceCount: number;
  /** Verified invoices that have not been paid yet. */
  unpaidTotal: string;
}

/** What people who can see an expense or invoice may know about its payment. */
export interface PaymentInfo {
  number: string;
  status: PaymentStatus;
  paidOn: string | null;
  method: PaymentMethod | null;
  reference: string | null;
}

export interface InvoiceListItem {
  id: string;
  /** Our own reference, such as INV-000042. */
  number: string;
  /** The number printed on the vendor's invoice. */
  invoiceNumber: string;
  vendor: { id: string; name: string };
  department: { id: string; name: string };
  amount: string;
  invoiceDate: string;
  dueDate: string;
  status: InvoiceStatus;
  paymentStatus: PaymentStatus | null;
  overdue: boolean;
}

export interface InvoiceMatch {
  expense: {
    id: string;
    number: string;
    merchant: string;
    amount: string;
    expenseDate: string;
    submitter: string;
    status: ExpenseStatus;
  };
  reason: string;
  /** Only approved expenses of the same amount can settle an invoice. */
  canMatch: boolean;
}

export interface InvoiceDetail extends InvoiceListItem {
  description: string;
  document: { fileName: string; contentType: string; size: number } | null;
  /** Whoever entered or last changed it. Someone else has to review it. */
  enteredBy: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewComment: string | null;
  matchedExpense: { id: string; number: string } | null;
  payment: PaymentInfo | null;
  warnings: { message: string; related: { id: string; number: string } }[];
  possibleMatches: InvoiceMatch[];
  /** Filled in while the invoice is waiting for review. */
  budgetImpact: BudgetImpact[];
  canReview: boolean;
}

export interface InvoiceSummary {
  /** Invoices the viewer can review now. */
  toReview: number;
  unpaidTotal: string;
  overdue: number;
}

export interface Payment extends PaymentInfo {
  id: string;
  kind: PaymentKind;
  amount: string;
  payee: string;
  /** The expense or invoice being paid. */
  source: { id: string; number: string; title: string };
  dueDate: string | null;
  authorizedBy: string | null;
  authorizedAt: string | null;
  recordedBy: string | null;
  /** False when the viewer approved it earlier, or when the money is for them. */
  canAct: boolean;
}

export interface PaymentSummary {
  ready: { count: number; total: string };
  authorized: { count: number; total: string };
  paidThisMonth: { count: number; total: string };
  /** Payments the viewer can authorize now. */
  waiting: number;
}

export interface Reimbursement extends PaymentInfo {
  id: string;
  amount: string;
  approvedAt: string;
  expense: { id: string; number: string; merchant: string; category: string };
}

export interface ReimbursementSummary {
  toCome: string;
  paidThisYear: string;
}

/** A verified invoice is described by how far its payment has come. */
export type InvoiceStage = Exclude<InvoiceStatus, 'VERIFIED'> | PaymentStatus;

export const invoiceStage = ({
  status,
  paymentStatus,
}: Pick<InvoiceListItem, 'status' | 'paymentStatus'>): InvoiceStage =>
  status === 'VERIFIED' ? (paymentStatus ?? 'READY') : status;

export const INVOICE_STAGE_LABELS: Record<InvoiceStage, string> = {
  RECEIVED: 'To review',
  READY: 'Verified',
  AUTHORIZED: 'Payment authorized',
  PAID: 'Paid',
  MATCHED: 'Paid by employee',
  REJECTED: 'Rejected',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  BANK_TRANSFER: 'Bank transfer',
  UPI: 'UPI',
  CHEQUE: 'Cheque',
  CASH: 'Cash',
  OTHER: 'Other',
};

/** How far an approved expense has come. */
export const EXPENSE_PAYMENT_LABELS: Record<PaymentStatus, string> = {
  READY: 'Approved',
  AUTHORIZED: 'Payment authorized',
  PAID: 'Paid',
};
