import type {
  ChangePasswordInput,
  CreateDepartmentInput,
  CreateEmployeeInput,
  Department,
  Employee,
  EmployeeQuery,
  ManagerOption,
  Page,
  PeopleSummary,
  UpdateDepartmentInput,
  UpdateEmployeeInput,
  UpdateProfileInput,
} from '@finance/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiJson, queryString } from './client';

const KEY = 'people';

export function useEmployees(query: Partial<EmployeeQuery>, enabled = true) {
  const search = queryString(query);
  return useQuery({
    queryKey: [KEY, 'list', search],
    queryFn: () => api<Page<Employee>>(`/employees?${search}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function usePeopleSummary() {
  return useQuery({
    queryKey: [KEY, 'summary'],
    queryFn: () => api<PeopleSummary>('/employees/summary'),
  });
}

export function useDepartments() {
  return useQuery({
    queryKey: [KEY, 'departments'],
    queryFn: () => api<Department[]>('/departments'),
  });
}

export function useManagerOptions() {
  return useQuery({
    queryKey: [KEY, 'managers'],
    queryFn: () => api<ManagerOption[]>('/employees/manager-options'),
  });
}

export function useProfile() {
  return useQuery({ queryKey: [KEY, 'profile'], queryFn: () => api<Employee>('/profile') });
}

/** Any change can affect lists, counts and options, so everything about people is refreshed. */
function usePeopleMutation<Input, Result>(mutationFn: (input: Input) => Promise<Result>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export const useCreateEmployee = () =>
  usePeopleMutation((input: CreateEmployeeInput) => apiJson<Employee>('POST', '/employees', input));

export const useUpdateEmployee = (id: string) =>
  usePeopleMutation((input: UpdateEmployeeInput) =>
    apiJson<Employee>('PATCH', `/employees/${id}`, input),
  );

export const useResetPassword = (id: string) =>
  useMutation({
    mutationFn: (password: string) =>
      apiJson<void>('POST', `/employees/${id}/password`, { password }),
  });

export const useCreateDepartment = () =>
  usePeopleMutation((input: CreateDepartmentInput) =>
    apiJson<Department>('POST', '/departments', input),
  );

export const useUpdateDepartment = (id: string) =>
  usePeopleMutation((input: UpdateDepartmentInput) =>
    apiJson<Department>('PATCH', `/departments/${id}`, input),
  );

export const useUpdateProfile = () =>
  usePeopleMutation((input: UpdateProfileInput) => apiJson<Employee>('PATCH', '/profile', input));

export const useChangePassword = () =>
  useMutation({
    mutationFn: (input: ChangePasswordInput) => apiJson<void>('POST', '/profile/password', input),
  });
