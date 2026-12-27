import { z } from 'zod';
import { amountTextSchema, type ExpenseListItem } from './expenses.js';

/** In the order they happen. */
export const APPROVAL_LEVELS = ['MANAGER', 'SENIOR_MANAGER', 'FINANCE'] as const;
export const APPROVAL_STEP_STATUSES = [
  'WAITING',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'INFO_REQUESTED',
  'SKIPPED',
  'CANCELLED',
] as const;
export const NOTIFICATION_TYPES = [
  'APPROVAL_NEEDED',
  'INFO_REQUESTED',
  'EXPENSE_APPROVED',
  'EXPENSE_REJECTED',
  'EXPENSE_PAID',
  'BUDGET_ALERT',
] as const;

const reasonSchema = z.string().trim().min(5, 'Explain in at least 5 characters').max(500);

export const decisionSchema = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('APPROVE'),
    comment: z.string().trim().min(1).max(500).nullable(),
  }),
  z.object({ decision: z.literal('REJECT'), comment: reasonSchema }),
  z.object({ decision: z.literal('REQUEST_INFO'), comment: reasonSchema }),
]);

export const approvalRuleInputSchema = z.object({
  /** The step applies to expenses of this amount or more. */
  minAmount: amountTextSchema,
  dueHours: z.coerce.number().int().min(1, 'Enter at least 1 hour').max(720),
  isActive: z.boolean(),
});

export const approvalQuerySchema = z.object({
  view: z.enum(['waiting', 'decided']).default('waiting'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type ApprovalLevel = (typeof APPROVAL_LEVELS)[number];
export type ApprovalStepStatus = (typeof APPROVAL_STEP_STATUSES)[number];
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export type DecisionInput = z.infer<typeof decisionSchema>;
export type ApprovalRuleInput = z.infer<typeof approvalRuleInputSchema>;
export type ApprovalQuery = z.infer<typeof approvalQuerySchema>;

export interface ApprovalRule {
  level: ApprovalLevel;
  minAmount: string;
  dueHours: number;
  isActive: boolean;
}

export interface ApprovalStep {
  id: string;
  /** Goes up each time the expense is submitted again. */
  round: number;
  level: ApprovalLevel;
  status: ApprovalStepStatus;
  /** The person asked to decide. Null when any member of a group can. */
  approver: string | null;
  group: 'FINANCE' | 'ADMIN' | null;
  dueAt: string | null;
  escalated: boolean;
  decidedBy: string | null;
  decidedAt: string | null;
  comment: string | null;
}

export interface ApprovalItem {
  stepId: string;
  level: ApprovalLevel;
  status: ApprovalStepStatus;
  dueAt: string | null;
  escalated: boolean;
  decidedAt: string | null;
  expense: ExpenseListItem;
}

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  expenseId: string | null;
  /** The page to open in the app. */
  link: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationList {
  items: Notification[];
  unread: number;
}
