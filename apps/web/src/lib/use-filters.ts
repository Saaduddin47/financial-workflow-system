import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Filters live in the address bar, so a filtered view can be shared or reloaded. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const appliedSearch = params.get('search') ?? '';
  const [search, setSearch] = useState(appliedSearch);

  function setFilter(name: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        if (name !== 'page') next.delete('page');
        return next;
      },
      { replace: true },
    );
  }

  // Waits for a pause in typing before searching.
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === appliedSearch) return;
    const timer = setTimeout(() => setFilter('search', trimmed), 300);
    return () => clearTimeout(timer);
  });

  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  return { params, page, setFilter, search, setSearch };
}
