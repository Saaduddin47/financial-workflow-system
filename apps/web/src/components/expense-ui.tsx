import type { ExpenseStatus, PaymentStatus } from '@finance/shared';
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
import type { Tone } from '../lib/tones';
import { IconTile } from './IconTile';

const STATUS_STYLES: Record<ExpenseStatus, string> = {
  DRAFT: 'bg-ink-100 text-ink-900',
  SUBMITTED: 'bg-plum-50 text-plum-700',
  INFO_REQUESTED: 'bg-marigold-50 text-marigold-700',
  APPROVED: 'bg-peacock-50 text-peacock-800',
  REJECTED: 'bg-coral-50 text-coral-700',
};

export function ExpenseStatusBadge({
  status,
  paymentStatus = null,
}: {
  status: ExpenseStatus;
  paymentStatus?: PaymentStatus | null;
}) {
  const paid = paymentStatus === 'PAID';
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${paid ? 'bg-peacock-700 text-white' : STATUS_STYLES[status]}`}
    >
      {paid ? 'Paid' : EXPENSE_STATUS_LABELS[status]}
    </span>
  );
}

/** Administrators can add any category, so unknown names fall back to a receipt. */
const CATEGORY_LOOKS: Record<string, { icon: LucideIcon; tone: Tone }> = {
  Travel: { icon: Plane, tone: 'peacock' },
  Meals: { icon: Utensils, tone: 'coral' },
  Accommodation: { icon: BedDouble, tone: 'plum' },
  'Office supplies': { icon: Paperclip, tone: 'marigold' },
  Software: { icon: Laptop, tone: 'peacock' },
  Training: { icon: GraduationCap, tone: 'plum' },
};

export function CategoryIcon({ name, large }: { name: string; large?: boolean }) {
  const { icon, tone } = CATEGORY_LOOKS[name] ?? { icon: ReceiptText, tone: 'marigold' };
  return <IconTile icon={icon} tone={tone} large={large} />;
}
