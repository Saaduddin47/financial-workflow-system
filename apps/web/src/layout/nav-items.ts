import type { Role } from '@finance/shared';
import {
  Banknote,
  Building2,
  ChartPie,
  CircleUserRound,
  ClipboardCheck,
  FileChartColumn,
  FileText,
  HandCoins,
  History,
  LayoutDashboard,
  type LucideIcon,
  ReceiptText,
  ShieldCheck,
  Store,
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

export const FINANCE_ROLES: Role[] = ['ADMIN', 'FINANCE'];

export const NAV_SECTIONS: { title: string | null; items: NavItem[] }[] = [
  {
    title: null,
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard },
      { to: '/expenses', label: 'Expenses', icon: ReceiptText },
      { to: '/reimbursements', label: 'Reimbursements', icon: HandCoins },
      { to: '/approvals', label: 'Approvals', icon: ClipboardCheck, roles: REVIEWER_ROLES },
    ],
  },
  {
    title: 'Finance',
    items: [
      { to: '/budgets', label: 'Budgets', icon: ChartPie, roles: REVIEWER_ROLES },
      { to: '/invoices', label: 'Invoices', icon: FileText, roles: FINANCE_ROLES },
      { to: '/payments', label: 'Payments', icon: Banknote, roles: FINANCE_ROLES },
      { to: '/vendors', label: 'Vendors', icon: Store, roles: FINANCE_ROLES },
      { to: '/reports', label: 'Reports', icon: FileChartColumn, roles: REVIEWER_ROLES },
      { to: '/audit', label: 'Audit trail', icon: History, roles: FINANCE_ROLES },
    ],
  },
  {
    title: 'Company',
    items: [
      { to: '/policies', label: 'Policies', icon: ShieldCheck },
      { to: '/people', label: 'People', icon: UsersRound, roles: DIRECTORY_ROLES },
      { to: '/departments', label: 'Departments', icon: Building2, roles: DIRECTORY_ROLES },
      { to: '/profile', label: 'Your profile', icon: CircleUserRound },
    ],
  },
];
