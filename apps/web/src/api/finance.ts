import type {
  InvoiceDetail,
  InvoiceInput,
  InvoiceListItem,
  InvoiceQuery,
  InvoiceReviewInput,
  InvoiceSummary,
  Page,
  Payment,
  PaymentQuery,
  PaymentSummary,
  RecordPaymentInput,
  Reimbursement,
  ReimbursementQuery,
  ReimbursementSummary,
  Vendor,
  VendorInput,
  VendorListItem,
  VendorQuery,
} from '@finance/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, apiJson, queryString } from './client';
import { EXPENSES_KEY, useExpenseMutation } from './expenses';

// Stored under the expenses key, because approvals create payments and matches link both sides.
const KEY = [EXPENSES_KEY, 'finance'];

export function useVendors(query: Partial<VendorQuery>) {
  const search = queryString(query);
  return useQuery({
    queryKey: [...KEY, 'vendors', search],
    queryFn: () => api<Page<VendorListItem>>(`/vendors?${search}`),
    placeholderData: keepPreviousData,
  });
}

export function useVendorOptions() {
  return useQuery({
    queryKey: [...KEY, 'vendor-options'],
    queryFn: () => api<{ id: string; name: string }[]>('/vendors/options'),
  });
}

export const useSaveVendor = (id?: string) =>
  useExpenseMutation((input: VendorInput) =>
    id
      ? apiJson<Vendor>('PUT', `/vendors/${id}`, input)
      : apiJson<Vendor>('POST', '/vendors', input),
  );

export function useInvoices(query: Partial<InvoiceQuery>) {
  const search = queryString(query);
  return useQuery({
    queryKey: [...KEY, 'invoices', search],
    queryFn: () => api<Page<InvoiceListItem>>(`/invoices?${search}`),
    placeholderData: keepPreviousData,
  });
}

/** Also drives the count in the menu, so it is checked every minute. */
export function useInvoiceSummary(enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'invoice-summary'],
    queryFn: () => api<InvoiceSummary>('/invoices/summary'),
    refetchInterval: 60_000,
    enabled,
  });
}

export function useInvoice(id: string) {
  return useQuery({
    queryKey: [...KEY, 'invoice', id],
    queryFn: () => api<InvoiceDetail>(`/invoices/${id}`),
  });
}

export const useSaveInvoice = (id?: string) =>
  useExpenseMutation((input: InvoiceInput) =>
    id
      ? apiJson<InvoiceDetail>('PUT', `/invoices/${id}`, input)
      : apiJson<InvoiceDetail>('POST', '/invoices', input),
  );

export const useSetInvoiceDocument = (id: string) =>
  useExpenseMutation((file: File) => {
    const body = new FormData();
    body.set('file', file);
    return api<InvoiceDetail>(`/invoices/${id}/document`, { method: 'POST', body });
  });

export const useReviewInvoice = (id: string) =>
  useExpenseMutation((input: InvoiceReviewInput) =>
    apiJson<InvoiceDetail>('POST', `/invoices/${id}/review`, input),
  );

export const useReopenInvoice = (id: string) =>
  useExpenseMutation(() => api<InvoiceDetail>(`/invoices/${id}/reopen`, { method: 'POST' }));

export function usePayments(query: Partial<PaymentQuery>) {
  const search = queryString(query);
  return useQuery({
    queryKey: [...KEY, 'payments', search],
    queryFn: () => api<Page<Payment>>(`/payments?${search}`),
    placeholderData: keepPreviousData,
  });
}

/** Also drives the count in the menu, so it is checked every minute. */
export function usePaymentSummary(enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'payment-summary'],
    queryFn: () => api<PaymentSummary>('/payments/summary'),
    refetchInterval: 60_000,
    enabled,
  });
}

export const useAuthorizePayment = (id: string) =>
  useExpenseMutation(() => api<void>(`/payments/${id}/authorize`, { method: 'POST' }));

export const useCancelAuthorization = (id: string) =>
  useExpenseMutation(() => api<void>(`/payments/${id}/cancel-authorization`, { method: 'POST' }));

export const useRecordPayment = (id: string) =>
  useExpenseMutation((input: RecordPaymentInput) =>
    apiJson<void>('POST', `/payments/${id}/record`, input),
  );

export function useReimbursements(query: Partial<ReimbursementQuery>) {
  const search = queryString(query);
  return useQuery({
    queryKey: [...KEY, 'reimbursements', search],
    queryFn: () => api<Page<Reimbursement>>(`/reimbursements?${search}`),
    placeholderData: keepPreviousData,
  });
}

export function useReimbursementSummary() {
  return useQuery({
    queryKey: [...KEY, 'reimbursement-summary'],
    queryFn: () => api<ReimbursementSummary>('/reimbursements/summary'),
  });
}
