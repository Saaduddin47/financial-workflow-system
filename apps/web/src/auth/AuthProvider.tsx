import type { LoginInput, SessionUser } from '@finance/shared';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { login, logout, refreshSession, setSessionExpiredHandler } from '../api/client';
import { AuthContext, type AuthState } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  const endSession = useCallback(() => {
    // Cached data belongs to the previous user.
    queryClient.clear();
    setState({ status: 'signedOut' });
  }, [queryClient]);

  const restore = useCallback(() => {
    refreshSession().then(
      (session) =>
        setState(session ? { status: 'signedIn', user: session.user } : { status: 'signedOut' }),
      () => setState({ status: 'unavailable' }),
    );
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(endSession);
    restore();
  }, [endSession, restore]);

  const value = useMemo(
    () => ({
      state,
      signIn: async (input: LoginInput) => {
        const { user } = await login(input);
        setState({ status: 'signedIn', user });
      },
      signOut: async () => {
        await logout();
        endSession();
      },
      updateUser: (changes: Partial<SessionUser>) => {
        setState((current) =>
          current.status === 'signedIn'
            ? { ...current, user: { ...current.user, ...changes } }
            : current,
        );
      },
      retry: () => {
        setState({ status: 'loading' });
        restore();
      },
    }),
    [state, endSession, restore],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
