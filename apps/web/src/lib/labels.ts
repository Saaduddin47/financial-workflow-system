import type { ApprovalLevel, ExpenseStatus, Role } from '@finance/shared';

export {
  INVOICE_STAGE_LABELS,
  type InvoiceStage,
  invoiceStage,
  PAYMENT_METHOD_LABELS,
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
