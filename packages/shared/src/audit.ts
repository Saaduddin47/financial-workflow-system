import { z } from 'zod';

/** What finance may look through. Administrators also see accounts and sign-ins. */
export const FINANCIAL_ENTITIES = [
  'Expense',
  'Invoice',
  'Payment',
  'Budget',
  'Vendor',
  'PolicyRule',
  'ApprovalRule',
  'ExpenseCategory',
  'Report',
] as const;
export const AUDIT_ENTITIES = [...FINANCIAL_ENTITIES, 'User', 'Department'] as const;

export const auditQuerySchema = z.object({
  /** Part of a person's name. */
  search: z.string().trim().max(100).optional(),
  entityType: z.enum(AUDIT_ENTITIES).optional(),
  entityId: z.string().trim().max(60).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type AuditEntity = (typeof AUDIT_ENTITIES)[number];
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export interface AuditItem {
  id: string;
  createdAt: string;
  /** Null for the system itself, and for a failed sign-in with an unknown address. */
  actor: { id: string; fullName: string } | null;
  /** Such as "expense.submitted". */
  action: string;
  entityType: string;
  entityId: string | null;
  /** Such as "EXP-000003", for entries that do not say it themselves. */
  reference: string | null;
  before: unknown;
  after: unknown;
  /** Names of the people and departments that `before` and `after` refer to by id. */
  names: Record<string, string>;
  ipAddress: string | null;
  /** The entry is about someone's private draft, so its contents are left out. */
  isPrivate: boolean;
}
