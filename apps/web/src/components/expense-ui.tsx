import type { ExpenseStatus } from '@finance/shared';
import {
  BedDouble,
  GraduationCap,
  Laptop,
  type LucideIcon,
  Paperclip,
  Plane,
  ReceiptText,
  Utensils,
} from 'lucide-react';
import { EXPENSE_STATUS_LABELS } from '../lib/labels';

const STATUS_STYLES: Record<ExpenseStatus, string> = {
  DRAFT: 'bg-ink-100 text-ink-900',
  SUBMITTED: 'bg-plum-50 text-plum-700',
  INFO_REQUESTED: 'bg-marigold-50 text-marigold-700',
  APPROVED: 'bg-peacock-50 text-peacock-800',
  REJECTED: 'bg-coral-50 text-coral-700',
};

export function ExpenseStatusBadge({ status }: { status: ExpenseStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${STATUS_STYLES[status]}`}
    >
      {EXPENSE_STATUS_LABELS[status]}
    </span>
  );
}

const PEACOCK = 'from-peacock-400 to-peacock-200';
const MARIGOLD = 'from-marigold-400 to-[#ffd98a]';
const CORAL = 'from-coral-500 to-[#ffb59f]';
const PLUM = 'from-plum-500 to-[#e5a5e2]';

/** Administrators can add any category, so unknown names fall back to a receipt. */
const CATEGORY_LOOKS: Record<string, { icon: LucideIcon; tone: string }> = {
  Travel: { icon: Plane, tone: PEACOCK },
  Meals: { icon: Utensils, tone: CORAL },
  Accommodation: { icon: BedDouble, tone: PLUM },
  'Office supplies': { icon: Paperclip, tone: MARIGOLD },
  Software: { icon: Laptop, tone: PEACOCK },
  Training: { icon: GraduationCap, tone: PLUM },
};

export function CategoryIcon({ name, large = false }: { name: string; large?: boolean }) {
  const { icon: Icon, tone } = CATEGORY_LOOKS[name] ?? { icon: ReceiptText, tone: MARIGOLD };
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center bg-linear-to-br text-ink-950 ${tone} ${large ? 'size-14 rounded-2xl' : 'size-11 rounded-xl'}`}
    >
      <Icon size={large ? 24 : 19} />
    </span>
  );
}
