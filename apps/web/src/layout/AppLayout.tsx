import * as Dialog from '@radix-ui/react-dialog';
import { Menu, RefreshCw, ServerOff, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/auth-context';
import { Aurora } from '../components/Aurora';
import { Logo } from '../components/Logo';
import { NotificationBell } from './NotificationBell';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  const { state, retry } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  if (state.status === 'loading') return <LoadingScreen />;
  if (state.status === 'unavailable') {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <div role="alert" className="card max-w-sm text-center">
          <ServerOff aria-hidden size={32} className="mx-auto text-coral-500" />
          <h1 className="mt-4 text-lg font-bold">The server cannot be reached</h1>
          <p className="mt-1 text-sm text-ink-600">Check your connection, then try again.</p>
          <button className="btn-primary mt-6" type="button" onClick={retry}>
            <RefreshCw aria-hidden size={16} />
            Try again
          </button>
        </div>
      </main>
    );
  }
  if (state.status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return (
    <div className="min-h-dvh lg:pl-72">
      <aside className="surface-ink fixed inset-y-0 left-0 hidden w-72 lg:block">
        <Aurora />
        <Sidebar user={state.user} />
      </aside>

      <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <header className="surface-ink sticky top-0 z-30 flex items-center justify-between px-4 py-3 lg:hidden">
          <Logo />
          <div className="flex items-center gap-1">
            <NotificationBell />
            <Dialog.Trigger
              aria-label="Open menu"
              className="flex size-11 items-center justify-center rounded-xl hover:bg-white/10"
            >
              <Menu aria-hidden size={22} />
            </Dialog.Trigger>
          </div>
        </header>
        <AnimatePresence>
          {menuOpen && (
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  className="fixed inset-0 z-40 bg-ink-950/60 backdrop-blur-sm lg:hidden"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                />
              </Dialog.Overlay>
              <Dialog.Content asChild forceMount aria-describedby={undefined}>
                <motion.div
                  className="surface-ink fixed inset-y-0 left-0 z-50 w-80 max-w-[88vw] lg:hidden"
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={{ type: 'spring', stiffness: 380, damping: 38 }}
                >
                  <Dialog.Title className="sr-only">Menu</Dialog.Title>
                  <Aurora />
                  <Sidebar user={state.user} onNavigate={() => setMenuOpen(false)} />
                  <Dialog.Close
                    aria-label="Close menu"
                    className="absolute top-6 right-3 flex size-11 items-center justify-center rounded-xl hover:bg-white/10"
                  >
                    <X aria-hidden size={20} />
                  </Dialog.Close>
                </motion.div>
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </AnimatePresence>
      </Dialog.Root>

      <main key={location.pathname} className="mx-auto max-w-7xl animate-enter p-4 sm:p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div role="status" className="min-h-dvh p-4 sm:p-6 lg:p-8 lg:pl-80">
      <span className="sr-only">Loading…</span>
      <div className="skeleton h-44 rounded-3xl" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="skeleton h-28 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
