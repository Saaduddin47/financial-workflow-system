import { loginSchema } from '@finance/shared';
import { ArrowRight, CircleAlert, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { type FormEvent, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ApiError } from '../api/client';
import { Aurora } from '../components/Aurora';
import { Logo } from '../components/Logo';
import { useAuth } from './auth-context';
import { WorkflowIllustration } from './WorkflowIllustration';

export function LoginPage() {
  const { state, signIn } = useAuth();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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
    <div className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[1.1fr_1fr] lg:grid-rows-1">
      <section className="surface-ink flex flex-col justify-between gap-10 px-6 py-6 lg:p-12 xl:p-16">
        <Aurora />
        <Logo />
        <div className="hidden max-w-lg lg:block">
          <h2 className="text-4xl leading-tight font-bold tracking-tight xl:text-5xl">
            Every expense,{' '}
            <span className="bg-linear-to-r from-peacock-400 via-marigold-400 to-coral-500 bg-clip-text text-transparent">
              from receipt to repayment.
            </span>
          </h2>
          <div className="mt-10">
            <WorkflowIllustration />
          </div>
        </div>
        <p className="hidden text-sm text-white/70 lg:block">
          Every decision is recorded in a permanent audit trail.
        </p>
      </section>

      <main className="flex items-start justify-center px-6 py-12 sm:items-center">
        <motion.div
          className="w-full max-w-sm"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        >
          <h1 className="text-3xl font-bold tracking-tight">Welcome back</h1>
          <p className="mt-2 text-ink-600">Sign in with your work account.</p>

          <form className="mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
            <label className="label">
              Email
              <input
                className="field"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="you@company.com"
                required
              />
            </label>
            <div>
              <label className="label" htmlFor="password">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  className="field pr-12"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-xl text-ink-600 hover:text-peacock-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((shown) => !shown)}
                >
                  {showPassword ? <EyeOff aria-hidden size={18} /> : <Eye aria-hidden size={18} />}
                </button>
              </div>
            </div>
            {error && (
              <motion.p
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-coral-50 p-3 text-sm font-medium text-coral-700"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <CircleAlert aria-hidden size={18} className="mt-px shrink-0" />
                {error}
              </motion.p>
            )}
            <button className="btn-primary group w-full" type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <LoaderCircle aria-hidden size={18} className="animate-spin" />
                  Signing in…
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight
                    aria-hidden
                    size={18}
                    className="transition-transform group-hover:translate-x-1"
                  />
                </>
              )}
            </button>
          </form>
        </motion.div>
      </main>
    </div>
  );
}
