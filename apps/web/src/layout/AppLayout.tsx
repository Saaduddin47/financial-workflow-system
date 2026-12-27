import type { Role } from '@finance/shared';
import { House, LogOut, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/auth-context';
import { ROLE_LABELS } from '../lib/labels';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Omit to show the link to everyone. The API enforces access either way. */
  roles?: Role[];
}

const NAV_ITEMS: NavItem[] = [{ to: '/', label: 'Home', icon: House }];

export function AppLayout() {
  const { state, signOut, retry } = useAuth();
  const location = useLocation();
  const [signOutFailed, setSignOutFailed] = useState(false);

  if (state.status === 'loading') {
    return (
      <p role="status" className="p-8 text-sm text-slate-600">
        Loading…
      </p>
    );
  }
  if (state.status === 'unavailable') {
    return (
      <div role="alert" className="p-8 text-sm">
        <p>The server cannot be reached right now.</p>
        <button className="btn-secondary mt-4" type="button" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }
  if (state.status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  const { user } = state;
  const items = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(user.role));

  return (
    <div className="min-h-screen md:grid md:grid-cols-[14rem_1fr]">
      <aside className="border-b border-slate-200 bg-white p-4 md:border-r md:border-b-0">
        <p className="px-3 text-sm font-semibold text-teal-800">Financial Workflow</p>
        <nav aria-label="Main" className="mt-4 flex flex-wrap gap-1 md:flex-col">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium ${
                  isActive ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-100'
                }`
              }
            >
              <Icon aria-hidden size={16} />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div>
        <header className="flex items-center justify-end gap-4 border-b border-slate-200 bg-white px-6 py-3">
          {signOutFailed && (
            <p role="alert" className="text-sm text-red-700">
              Sign out failed. Try again.
            </p>
          )}
          <p className="text-right text-sm">
            <span className="block font-medium">{user.fullName}</span>
            <span className="block text-xs text-slate-600">{ROLE_LABELS[user.role]}</span>
          </p>
          <button
            className="btn-secondary"
            type="button"
            onClick={() => {
              setSignOutFailed(false);
              signOut().catch(() => setSignOutFailed(true));
            }}
          >
            <LogOut aria-hidden size={16} />
            Sign out
          </button>
        </header>
        <main className="p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
