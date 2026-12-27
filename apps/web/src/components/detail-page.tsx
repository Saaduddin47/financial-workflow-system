import { ArrowLeft, History } from 'lucide-react';
import { Link } from 'react-router-dom';

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="group inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-600 hover:text-peacock-700"
    >
      <ArrowLeft
        aria-hidden
        size={16}
        className="transition-transform group-hover:-translate-x-1"
      />
      {label}
    </Link>
  );
}

/** Opens the audit trail of one record. */
export function HistoryLink({ entityId }: { entityId: string }) {
  return (
    <Link to={`/audit?entityId=${entityId}`} className="btn-secondary">
      <History aria-hidden size={16} />
      History
    </Link>
  );
}

export function DetailList({ items }: { items: [label: string, value: string][] }) {
  return (
    <dl className="mt-5 grid gap-4 border-t border-ink-100 pt-5 text-sm sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-ink-600">{label}</dt>
          <dd className="mt-0.5 font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DetailSkeleton() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Loading…</span>
      <div className="skeleton h-48 rounded-3xl" />
      <div className="skeleton h-72 rounded-2xl" />
    </div>
  );
}
