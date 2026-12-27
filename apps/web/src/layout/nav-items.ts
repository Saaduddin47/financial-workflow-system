import type { Role } from '@finance/shared';
import { LayoutDashboard, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Omit to show the link to everyone. The API enforces access either way. */
  roles?: Role[];
}

export const NAV_ITEMS: NavItem[] = [{ to: '/', label: 'Overview', icon: LayoutDashboard }];
