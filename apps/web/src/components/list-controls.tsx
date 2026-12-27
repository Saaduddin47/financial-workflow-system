import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { motion } from 'motion/react';

export function Tabs({
  id,
  label,
  tabs,
  value,
  onChange,
}: {
  /** Unique on the page. The highlight slides between buttons that share it. */
  id: string;
  label: string;
  tabs: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-xl bg-ink-100 p-1">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={`relative min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${value === tab.value ? 'text-ink-950' : 'text-ink-600 hover:text-ink-950'}`}
        >
          {value === tab.value && (
            <motion.span
              layoutId={id}
              className="absolute inset-0 rounded-lg bg-white shadow-soft"
              transition={{ type: 'spring', stiffness: 400, damping: 34 }}
            />
          )}
          <span className="relative">{tab.label}</span>
        </button>
      ))}
    </div>
  );
}

export function SearchBox({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <Search
        aria-hidden
        size={18}
        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-500"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        className="field mt-0! pl-11"
        value={value}
        maxLength={100}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function Pager({
  page,
  pageSize,
  total,
  noun,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  noun: [singular: string, plural: string];
  onPage: (page: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between gap-4 border-t border-ink-100 p-4 text-sm text-ink-600">
      <p aria-live="polite">
        {total} {total === 1 ? noun[0] : noun[1]}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Previous page"
          className="btn-secondary px-3!"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft aria-hidden size={18} />
        </button>
        <span>
          {page} of {pageCount}
        </span>
        <button
          type="button"
          aria-label="Next page"
          className="btn-secondary px-3!"
          disabled={page >= pageCount}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight aria-hidden size={18} />
        </button>
      </div>
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div role="status" className="space-y-3 p-4">
      <span className="sr-only">Loading…</span>
      {[0, 1, 2, 3, 4].map((key) => (
        <div key={key} className="skeleton h-14" />
      ))}
    </div>
  );
}
