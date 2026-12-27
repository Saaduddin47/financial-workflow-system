import type { LoginInput, SessionUser } from '@finance/shared';
import { createContext, useContext } from 'react';

export type AuthState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: SessionUser };

export interface AuthContextValue {
  state: AuthState;
  signIn: (input: LoginInput) => Promise<void>;
  signOut: () => Promise<void>;
  updateUser: (changes: Partial<SessionUser>) => void;
  retry: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

/** For pages rendered inside the signed-in layout. */
export function useCurrentUser(): SessionUser {
  const { state } = useAuth();
  if (state.status !== 'signedIn') throw new Error('useCurrentUser requires a signed-in user');
  return state.user;
}
