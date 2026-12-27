import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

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
