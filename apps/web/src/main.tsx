import './lib/zod-config';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { Toaster } from 'sonner';
import { ApiError } from './api/client';
import { AuthProvider } from './auth/AuthProvider';
import { LoginPage } from './auth/LoginPage';
import { RequireRole } from './auth/RequireRole';
import { AppLayout } from './layout/AppLayout';
import { DIRECTORY_ROLES, FINANCE_ROLES, REVIEWER_ROLES } from './layout/nav-items';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Repeating a rejected request cannot succeed; only retry network and server failures.
      retry: (failures, error) =>
        failures < 2 && !(error instanceof ApiError && error.status < 500),
    },
  },
});

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/',
    element: <AppLayout />,
    hydrateFallbackElement: <></>,
    // Pages load on first visit, which keeps the initial download small.
    children: [
      {
        index: true,
        lazy: async () => ({ Component: (await import('./pages/HomePage')).HomePage }),
      },
      {
        path: 'expenses',
        lazy: async () => ({ Component: (await import('./pages/ExpensesPage')).ExpensesPage }),
      },
      {
        path: 'expenses/:id',
        lazy: async () => ({ Component: (await import('./pages/ExpensePage')).ExpensePage }),
      },
      {
        path: 'reimbursements',
        lazy: async () => ({
          Component: (await import('./pages/ReimbursementsPage')).ReimbursementsPage,
        }),
      },
      {
        path: 'policies',
        lazy: async () => ({ Component: (await import('./pages/PoliciesPage')).PoliciesPage }),
      },
      {
        path: 'profile',
        lazy: async () => ({ Component: (await import('./pages/ProfilePage')).ProfilePage }),
      },
      {
        element: <RequireRole roles={REVIEWER_ROLES} />,
        children: [
          {
            path: 'approvals',
            lazy: async () => ({
              Component: (await import('./pages/ApprovalsPage')).ApprovalsPage,
            }),
          },
          {
            path: 'budgets',
            lazy: async () => ({ Component: (await import('./pages/BudgetsPage')).BudgetsPage }),
          },
          {
            path: 'budgets/:id',
            lazy: async () => ({
              Component: (await import('./pages/DepartmentBudgetPage')).DepartmentBudgetPage,
            }),
          },
          {
            path: 'reports',
            lazy: async () => ({ Component: (await import('./pages/ReportsPage')).ReportsPage }),
          },
        ],
      },
      {
        element: <RequireRole roles={FINANCE_ROLES} />,
        children: [
          {
            path: 'invoices',
            lazy: async () => ({ Component: (await import('./pages/InvoicesPage')).InvoicesPage }),
          },
          {
            path: 'invoices/:id',
            lazy: async () => ({ Component: (await import('./pages/InvoicePage')).InvoicePage }),
          },
          {
            path: 'payments',
            lazy: async () => ({ Component: (await import('./pages/PaymentsPage')).PaymentsPage }),
          },
          {
            path: 'vendors',
            lazy: async () => ({ Component: (await import('./pages/VendorsPage')).VendorsPage }),
          },
          {
            path: 'audit',
            lazy: async () => ({ Component: (await import('./pages/AuditPage')).AuditPage }),
          },
        ],
      },
      {
        element: <RequireRole roles={DIRECTORY_ROLES} />,
        children: [
          {
            path: 'people',
            lazy: async () => ({ Component: (await import('./pages/PeoplePage')).PeoplePage }),
          },
          {
            path: 'departments',
            lazy: async () => ({
              Component: (await import('./pages/DepartmentsPage')).DepartmentsPage,
            }),
          },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

// After an update, an open tab still asks for pages of the old version. Loading the app again fixes it.
window.addEventListener('vite:preloadError', () => window.location.reload());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
          <Toaster position="top-right" richColors closeButton />
        </AuthProvider>
      </QueryClientProvider>
    </MotionConfig>
  </StrictMode>,
);
