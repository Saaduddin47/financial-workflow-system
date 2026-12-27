import type {
  ApprovalItem,
  ApprovalLevel,
  ApprovalQuery,
  ApprovalRule,
  ApprovalRuleInput,
  DecisionInput,
  Page,
} from '@finance/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, apiJson, queryString } from './client';
import { EXPENSES_KEY, useExpenseMutation } from './expenses';

// Stored under the expenses key, because every change to an expense can change its approvals.
const KEY = [EXPENSES_KEY, 'approvals'];

export function useApprovals(query: Partial<ApprovalQuery>) {
  const search = queryString(query);
  return useQuery({
    queryKey: [...KEY, 'list', search],
    queryFn: () => api<Page<ApprovalItem>>(`/approvals?${search}`),
    placeholderData: keepPreviousData,
  });
}

export function useWaitingCount(enabled: boolean) {
  const count = useQuery({
    queryKey: [...KEY, 'count'],
    queryFn: () => api<{ waiting: number }>('/approvals/count'),
    refetchInterval: 60_000,
    enabled,
  });
  return count.data?.waiting ?? 0;
}

export const useDecide = (stepId: string) =>
  useExpenseMutation((input: DecisionInput) =>
    apiJson<void>('POST', `/approvals/${stepId}/decision`, input),
  );

export function useApprovalRules() {
  return useQuery({
    queryKey: [...KEY, 'rules'],
    queryFn: () => api<ApprovalRule[]>('/approval-rules'),
  });
}

export const useSaveApprovalRule = (level: ApprovalLevel) =>
  useExpenseMutation((input: ApprovalRuleInput) =>
    apiJson<ApprovalRule>('PUT', `/approval-rules/${level}`, input),
  );
