import type {
  ApprovalLevel,
  ExpenseStatus,
  InvoiceListItem,
  InvoiceStatus,
  PaymentMethod,
  PaymentStatus,
  Role,
} from '@finance/shared';

export const ROLE_LABELS: Record<Role, string> = {
  EMPLOYEE: 'Employee',
  MANAGER: 'Manager',
  FINANCE: 'Finance',
  ADMIN: 'Administrator',
};

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'In review',
  INFO_REQUESTED: 'Needs reply',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export const APPROVAL_LEVEL_LABELS: Record<ApprovalLevel, string> = {
  MANAGER: 'Manager',
  SENIOR_MANAGER: 'Senior manager',
  FINANCE: 'Finance',
};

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
