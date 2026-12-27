import { CircleAlert, LoaderCircle, type LucideIcon, RefreshCw } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { errorMessage } from '../lib/form';

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-1 text-ink-600">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-linear-to-br from-peacock-50 to-marigold-50 text-peacock-700">
        <Icon aria-hidden size={26} />
      </span>
      <p className="mt-4 font-bold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-ink-600">{text}</p>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-12 text-center">
      <CircleAlert aria-hidden size={28} className="text-coral-500" />
      <p className="mt-3 font-bold">This could not be loaded</p>
      <p className="mt-1 text-sm text-ink-600">{errorMessage(error)}</p>
      <button type="button" className="btn-secondary mt-4" onClick={onRetry}>
        <RefreshCw aria-hidden size={16} />
        Try again
      </button>
    </div>
  );
}

export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-xl bg-coral-50 p-3 text-sm font-medium text-coral-700"
    >
      <CircleAlert aria-hidden size={18} className="mt-px shrink-0" />
      {errorMessage(error)}
    </p>
  );
}

export function SubmitButton({
  pending,
  children,
  className = 'btn-primary',
  ...button
}: { pending: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="submit" className={className} disabled={pending} {...button}>
      {pending && <LoaderCircle aria-hidden size={16} className="animate-spin" />}
      {children}
    </button>
  );
}

export function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${active ? 'text-peacock-700' : 'text-ink-600'}`}
    >
      <span
        aria-hidden
        className={`size-2 rounded-full ${active ? 'bg-peacock-400' : 'bg-ink-200'}`}
      />
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}
