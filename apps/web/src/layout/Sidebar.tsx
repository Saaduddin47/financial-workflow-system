import type { SessionUser } from '@finance/shared';
import { LogOut } from 'lucide-react';
import { motion } from 'motion/react';
import { useId } from 'react';
import { NavLink } from 'react-router-dom';
import { toast } from 'sonner';
import { useWaitingCount } from '../api/approvals';
import { useInvoiceSummary, usePaymentSummary } from '../api/finance';
import { useAuth } from '../auth/auth-context';
import { Avatar } from '../components/Avatar';
import { Logo } from '../components/Logo';
import { ROLE_LABELS } from '../lib/labels';
import { FINANCE_ROLES, NAV_SECTIONS, REVIEWER_ROLES } from './nav-items';
import { NotificationBell } from './NotificationBell';

interface SidebarProps {
  user: SessionUser;
  onNavigate?: () => void;
}

/** Shared by the fixed desktop sidebar and the mobile drawer. */
export function Sidebar({ user, onNavigate }: SidebarProps) {
  const { signOut } = useAuth();
  // Keeps the sliding highlight separate when both copies are on the page.
  const highlightId = useId();
  const isFinance = FINANCE_ROLES.includes(user.role);
  const waiting: Record<string, number | undefined> = {
    '/approvals': useWaitingCount(REVIEWER_ROLES.includes(user.role)),
    '/invoices': useInvoiceSummary(isFinance).data?.toReview,
    '/payments': usePaymentSummary(isFinance).data?.waiting,
  };
  const sections = NAV_SECTIONS.map(({ title, items }) => ({
    title,
    items: items.filter((item) => !item.roles || item.roles.includes(user.role)),
  })).filter((section) => section.items.length > 0);

  return (
    <div className="flex h-full flex-col p-4">
      <div className="flex items-center justify-between px-2 py-3">
        <Logo />
        {/* The mobile drawer opens from a header that already has the bell. */}
        {!onNavigate && <NotificationBell />}
      </div>
      <nav aria-label="Main" className="mt-4 flex-1 space-y-5 overflow-y-auto">
        {sections.map(({ title, items }) => (
          <div key={title} className="space-y-1">
            {title && <h2 className="px-3 pb-1 text-xs font-semibold text-white/60">{title}</h2>}
            {items.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors ${
                    isActive ? 'text-ink-950' : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId={highlightId}
                        className="absolute inset-0 rounded-xl bg-linear-to-r from-peacock-400 to-marigold-400"
                        transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                      />
                    )}
                    <Icon
                      aria-hidden
                      size={19}
                      className="relative transition-transform group-hover:scale-110"
                    />
                    <span className="relative flex-1">{label}</span>
                    {(waiting[to] ?? 0) > 0 && (
                      <span
                        className={`relative flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold ${isActive ? 'bg-ink-950 text-white' : 'bg-marigold-400 text-ink-950'}`}
                      >
                        {waiting[to]}
                        <span className="sr-only"> waiting for you</span>
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
        <Avatar name={user.fullName} />
        <p className="min-w-0 flex-1 text-sm">
          <span className="block truncate font-semibold">{user.fullName}</span>
          <span className="block truncate text-xs text-white/70">{ROLE_LABELS[user.role]}</span>
        </p>
        <button
          type="button"
          aria-label="Sign out"
          title="Sign out"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white/80 transition hover:bg-white/10 hover:text-white"
          onClick={() => {
            signOut().catch(() => toast.error('Sign out failed. Please try again.'));
          }}
        >
          <LogOut aria-hidden size={18} />
        </button>
      </div>
    </div>
  );
}
