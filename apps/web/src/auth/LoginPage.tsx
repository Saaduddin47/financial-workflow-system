import { loginSchema } from '@finance/shared';
import { type FormEvent, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from './auth-context';

export function LoginPage() {
  const { state, signIn } = useAuth();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (state.status === 'signedIn') {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from ?? '/'} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = loginSchema.safeParse(Object.fromEntries(form));
    if (!input.success) {
      setError('Enter a valid email address and your password.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await signIn(input.data);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Cannot reach the server. Try again.');
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm">
        <h1 className="text-xl font-semibold">Financial Workflow System</h1>
        <p className="mt-1 text-sm text-slate-600">Sign in with your work account.</p>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
          <label className="block text-sm font-medium">
            Email
            <input className="field" name="email" type="email" autoComplete="username" required />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              className="field"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button className="btn-primary w-full" type="submit" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  );
}
