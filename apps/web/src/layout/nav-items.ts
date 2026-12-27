import type { Role } from '@finance/shared';
import {
  Building2,
  CircleUserRound,
  ClipboardCheck,
  LayoutDashboard,
  type LucideIcon,
  ReceiptText,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Omit to show the link to everyone. The API enforces access either way. */
  roles?: Role[];
}

export const DIRECTORY_ROLES: Role[] = ['ADMIN', 'FINANCE', 'MANAGER'];
export const REVIEWER_ROLES: Role[] = ['ADMIN', 'FINANCE', 'MANAGER'];

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/expenses', label: 'Expenses', icon: ReceiptText },
  { to: '/approvals', label: 'Approvals', icon: ClipboardCheck, roles: REVIEWER_ROLES },
  { to: '/policies', label: 'Policies', icon: ShieldCheck },
  { to: '/people', label: 'People', icon: UsersRound, roles: DIRECTORY_ROLES },
  { to: '/departments', label: 'Departments', icon: Building2, roles: DIRECTORY_ROLES },
  { to: '/profile', label: 'Your profile', icon: CircleUserRound },
];
