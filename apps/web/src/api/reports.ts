import type {
  AuditItem,
  AuditQuery,
  Dashboard,
  Page,
  Report,
  ReportFormat,
  ReportQuery,
  ReportType,
} from '@finance/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { api, download, queryString } from './client';
import { EXPENSES_KEY } from './expenses';

// Stored under the expenses key, because every approval and payment changes these amounts.
const KEY = [EXPENSES_KEY, 'reports'];

export function useDashboard() {
  return useQuery({
    queryKey: [...KEY, 'dashboard'],
    queryFn: () => api<Dashboard>('/reports/dashboard'),
  });
}

/** Waits while the filters are not valid. */
export function useReport(type: ReportType, query: ReportQuery | undefined) {
  const search = queryString(query ?? {});
  return useQuery({
    queryKey: [...KEY, type, search],
    queryFn: () => api<Report>(`/reports/${type}?${search}`),
    enabled: query !== undefined,
    // Keeps the page steady between filters, but never shows one report as another.
    placeholderData: (previous) => (previous?.type === type ? previous : undefined),
  });
}

export function useExportReport() {
  return useMutation({
    mutationFn: ({
      type,
      query,
      format,
    }: {
      type: ReportType;
      query: ReportQuery;
      format: ReportFormat;
    }) =>
      download(
        `/reports/${type}/export?${queryString({ ...query, format })}`,
        `${type}-${query.from}-to-${query.to}.${format}`,
      ),
  });
}

export function useAuditLog(query: Partial<AuditQuery>) {
  const search = queryString(query);
  return useQuery({
    queryKey: ['audit', search],
    queryFn: () => api<Page<AuditItem>>(`/audit-log?${search}`),
    placeholderData: keepPreviousData,
    // Almost everything people do adds an entry, so the list is never assumed to be current.
    staleTime: 0,
  });
}
