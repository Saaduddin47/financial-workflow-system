import type { Role } from '@finance/shared';
import { Navigate, Outlet } from 'react-router-dom';
import { useCurrentUser } from './auth-context';

/** Sends people away from pages they cannot use. The API enforces access either way. */
export function RequireRole({ roles }: { roles: Role[] }) {
  return roles.includes(useCurrentUser().role) ? <Outlet /> : <Navigate to="/" replace />;
}
