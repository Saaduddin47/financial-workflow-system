import { type AuditEntity, type AuditItem, formatMoney } from '@finance/shared';
import { formatDate } from './format';

export const ENTITY_LABELS: Record<AuditEntity, string> = {
  Expense: 'Expenses',
  Invoice: 'Invoices',
  Payment: 'Payments',
  Budget: 'Budgets',
  Vendor: 'Vendors',
  PolicyRule: 'Policies',
  ApprovalRule: 'Approval levels',
  ExpenseCategory: 'Categories',
  Report: 'Report exports',
  User: 'People and sign-ins',
  Department: 'Departments',
};

/** Only the names that would read badly when made from the action itself. */
const ACTIONS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.logout': 'Signed out',
  'auth.login_failed': 'Sign-in failed',
  'auth.refresh_token_reused': 'Old session token used again',
  'expense.step_approved': 'Expense approved at one level',
  'expense.step_rejected': 'Expense rejected',
  'expense.step_info_requested': 'More details requested',
  'expense.step_escalated': 'Approval passed to someone else',
  'expense.document_added': 'Document added to expense',
  'expense.document_removed': 'Document removed from expense',
  'invoice.document_set': 'Document added to invoice',
  'employee.password_reset': 'Password reset by an administrator',
  'profile.password_changed': 'Password changed',
};

/** Turns "payment.authorization_cancelled" into "Payment authorization cancelled". */
export function actionLabel(action: string): string {
  return ACTIONS[action] ?? sentence(action);
}

const FIELDS: Record<string, string> = {
  number: 'Reference',
  isActive: 'Active',
  minAmount: 'From amount',
  dueHours: 'Hours to decide',
  warnAt: 'Warning at (%)',
  poolRole: 'Assigned group',
  taxId: 'Tax number',
  payee: 'Paid to',
};

type Details = Record<string, unknown>;

export interface AuditChange {
  label: string;
  /** Null when the entry does not say what the value was before. */
  before: string | null;
  after: string;
}

const toDetails = (value: unknown): Details =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Details) : {};

/** What the entry is about, such as "EXP-000003" or a person's name. */
export function auditSubject({ before, after, reference }: AuditItem): string | null {
  if (reference) return reference;
  const details = { ...toDetails(before), ...toDetails(after) };
  const subject = ['number', 'fullName', 'name', 'report', 'fileName']
    .map((key) => details[key])
    .find((value) => typeof value === 'string');
  return subject ? String(subject) : null;
}

/** The changed fields of an update, or everything recorded about something new or removed. */
export function auditChanges({ before, after, names }: AuditItem): AuditChange[] {
  const old = toDetails(before);
  const current = after ? toDetails(after) : {};
  const isUpdate = Boolean(before && after);
  return Object.keys({ ...old, ...current }).flatMap((key) => {
    if (isTechnical(key, old[key] ?? current[key], names)) return [];
    const from = show(key, old[key], names);
    const to = show(key, current[key], names);
    if (from === to || (!isUpdate && !from && !to)) return [];
    const label = FIELDS[key] ?? sentence(key.replace(/Id$/, ''));
    return [
      isUpdate && key in old
        ? { label, before: from || 'Empty', after: to || 'Empty' }
        : { label, before: null, after: to || from },
    ];
  });
}

const HASH = /^[0-9a-f]{64}$/;

/** File fingerprints and ids matter as evidence, but mean nothing to a reader. */
function isTechnical(key: string, value: unknown, names: AuditItem['names']): boolean {
  if (key === 'id' || key === 'sha256' || key === 'size' || key === 'contentType') return true;
  if (key.endsWith('Id') && typeof value === 'string' && key !== 'taxId') return !names[value];
  const first: unknown = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' && HASH.test(first);
}

function show(key: string, value: unknown, names: AuditItem['names']): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    return value
      .map((item) => show('', item, names))
      .filter(Boolean)
      .join(', ');
  }
  if (typeof value === 'object') {
    const { fullName, name, message, title } = value as Details;
    return show('', fullName ?? name ?? message ?? title, names);
  }
  if (typeof value !== 'string') return String(value as number);
  if (/amount/i.test(key) && /^\d+(\.\d+)?$/.test(value)) return formatMoney(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  if (/^[A-Z]+(_[A-Z]+)*$/.test(value) && CODED.has(key)) return sentence(value.toLowerCase());
  return names[value] ?? value;
}

/** Fields that hold a fixed code. Names typed by people keep their capitals. */
const CODED = new Set(['role', 'poolRole', 'level', 'type', 'effect', 'period', 'method']);

/** Splits "invoiceNumber" and "invoice.reopened" into words. */
function sentence(text: string): string {
  const words = text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[._]/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
