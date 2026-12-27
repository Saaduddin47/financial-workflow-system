import type {
  CategoryInput,
  ExpenseCategory,
  ExpenseDetail,
  ExpenseInput,
  ExpenseListItem,
  ExpenseQuery,
  ExpenseSummary,
  Page,
  PolicyRule,
  PolicyRuleInput,
} from '@finance/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiJson, queryString } from './client';
import { NOTIFICATIONS_KEY } from './notifications';

export const EXPENSES_KEY = 'expenses';
const KEY = EXPENSES_KEY;

export function useExpenses(query: Partial<ExpenseQuery>) {
  const search = queryString(query);
  return useQuery({
    queryKey: [KEY, 'list', search],
    queryFn: () => api<Page<ExpenseListItem>>(`/expenses?${search}`),
    placeholderData: keepPreviousData,
  });
}

export function useExpense(id: string) {
  return useQuery({
    queryKey: [KEY, 'detail', id],
    queryFn: () => api<ExpenseDetail>(`/expenses/${id}`),
  });
}

export function useExpenseSummary() {
  return useQuery({
    queryKey: [KEY, 'summary'],
    queryFn: () => api<ExpenseSummary>('/expenses/summary'),
  });
}

export function useCategories() {
  return useQuery({
    queryKey: [KEY, 'categories'],
    queryFn: () => api<ExpenseCategory[]>('/expense-categories'),
  });
}

export function usePolicies() {
  return useQuery({
    queryKey: [KEY, 'policies'],
    queryFn: () => api<PolicyRule[]>('/policies'),
  });
}

/**
 * Any change can affect lists, totals, checks and approvals, so all of them are refreshed. A
 * refused change refreshes them too, because it usually means this page was out of date.
 */
export function useExpenseMutation<Input, Result>(mutationFn: (input: Input) => Promise<Result>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => {
      // Not awaited. The refresh can remove the button that was pressed, and its success or error
      // message would then never be shown.
      void queryClient.invalidateQueries({ queryKey: [KEY] });
      void queryClient.invalidateQueries({ queryKey: [NOTIFICATIONS_KEY] });
    },
  });
}

export const useCreateExpense = () =>
  useExpenseMutation((input: ExpenseInput) => apiJson<ExpenseDetail>('POST', '/expenses', input));

export const useUpdateExpense = (id: string) =>
  useExpenseMutation((input: ExpenseInput) =>
    apiJson<ExpenseDetail>('PUT', `/expenses/${id}`, input),
  );

export const useSubmitExpense = (id: string) =>
  useExpenseMutation((note: string | null) =>
    apiJson<ExpenseDetail>('POST', `/expenses/${id}/submit`, { note }),
  );

export const useWithdrawExpense = (id: string) =>
  useExpenseMutation(() => api<ExpenseDetail>(`/expenses/${id}/withdraw`, { method: 'POST' }));

export function useDeleteExpense(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>(`/expenses/${id}`, { method: 'DELETE' }),
    // The page for this expense is still open here, and reloading it now would show an error.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY], refetchType: 'none' }),
  });
}

export const useAddDocument = (id: string) =>
  useExpenseMutation((file: File) => {
    const body = new FormData();
    body.set('file', file);
    return api<ExpenseDetail>(`/expenses/${id}/documents`, { method: 'POST', body });
  });

export const useRemoveDocument = (id: string) =>
  useExpenseMutation((documentId: string) =>
    api<ExpenseDetail>(`/expenses/${id}/documents/${documentId}`, { method: 'DELETE' }),
  );

export async function openDocument(expenseId: string, documentId: string): Promise<void> {
  // Browsers block new tabs opened after a wait, so open one now and fill it in afterwards.
  const tab = window.open('', '_blank');
  try {
    const { url } = await api<{ url: string }>(
      `/expenses/${expenseId}/documents/${documentId}/link`,
    );
    if (!tab) {
      window.location.assign(url);
      return;
    }
    tab.opener = null;
    tab.location.replace(url);
  } catch (error) {
    tab?.close();
    throw error;
  }
}

export const useSaveCategory = (id?: string) =>
  useExpenseMutation((input: CategoryInput) =>
    id
      ? apiJson<ExpenseCategory>('PUT', `/expense-categories/${id}`, input)
      : apiJson<ExpenseCategory>('POST', '/expense-categories', input),
  );

export const useSavePolicy = (id?: string) =>
  useExpenseMutation((input: PolicyRuleInput) =>
    id
      ? apiJson<PolicyRule>('PUT', `/policies/${id}`, input)
      : apiJson<PolicyRule>('POST', '/policies', input),
  );
