import type { BudgetInput, BudgetOverview, BudgetQuery, DepartmentSummary } from '@finance/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, apiJson, queryString } from './client';
import { EXPENSES_KEY, useExpenseMutation } from './expenses';

// Stored under the expenses key, because every approval and payment changes these amounts.
const KEY = [EXPENSES_KEY, 'budgets'];

export function useBudgets(query: BudgetQuery) {
  const search = queryString(query);
  return useQuery({
    queryKey: [...KEY, 'overview', search],
    queryFn: () => api<BudgetOverview>(`/budgets?${search}`),
    placeholderData: keepPreviousData,
  });
}

export function useDepartmentBudget(id: string, query: BudgetQuery) {
  const search = queryString(query);
  return useQuery({
    queryKey: [...KEY, 'department', id, search],
    queryFn: () => api<DepartmentSummary>(`/budgets/departments/${id}?${search}`),
    // Keeps the page steady between periods, but never shows one department as another.
    placeholderData: (previous) => (previous?.department.id === id ? previous : undefined),
  });
}

export const useSetBudget = () =>
  useExpenseMutation((input: BudgetInput) =>
    apiJson<{ periods: number }>('PUT', '/budgets', input),
  );

export const useRemoveBudget = () =>
  useExpenseMutation((id: string) => api<void>(`/budgets/${id}`, { method: 'DELETE' }));
