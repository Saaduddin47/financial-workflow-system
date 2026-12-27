import type { Role } from '@finance/shared';
import { ROLE_LABELS } from '../lib/labels';

const STYLES: Record<Role, string> = {
  EMPLOYEE: 'bg-peacock-50 text-peacock-800',
  MANAGER: 'bg-marigold-50 text-marigold-700',
  FINANCE: 'bg-plum-50 text-plum-700',
  ADMIN: 'bg-coral-50 text-coral-700',
};

export function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${STYLES[role]}`}
    >
      {ROLE_LABELS[role]}
    </span>
  );
}
