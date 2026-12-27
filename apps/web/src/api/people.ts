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
import { api } from './client';

const KEY = 'people';

function send<T>(method: 'POST' | 'PATCH', path: string, body: object): Promise<T> {
  return api<T>(path, { method, body: JSON.stringify(body) });
}

export function useEmployees(query: Partial<EmployeeQuery>, enabled = true) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(name, String(value));
  }
  const search = params.toString();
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
  usePeopleMutation((input: CreateEmployeeInput) => send<Employee>('POST', '/employees', input));

export const useUpdateEmployee = (id: string) =>
  usePeopleMutation((input: UpdateEmployeeInput) =>
    send<Employee>('PATCH', `/employees/${id}`, input),
  );

export const useResetPassword = (id: string) =>
  useMutation({
    mutationFn: (password: string) => send<void>('POST', `/employees/${id}/password`, { password }),
  });

export const useCreateDepartment = () =>
  usePeopleMutation((input: CreateDepartmentInput) =>
    send<Department>('POST', '/departments', input),
  );

export const useUpdateDepartment = (id: string) =>
  usePeopleMutation((input: UpdateDepartmentInput) =>
    send<Department>('PATCH', `/departments/${id}`, input),
  );

export const useUpdateProfile = () =>
  usePeopleMutation((input: UpdateProfileInput) => send<Employee>('PATCH', '/profile', input));

export const useChangePassword = () =>
  useMutation({
    mutationFn: (input: ChangePasswordInput) => send<void>('POST', '/profile/password', input),
  });
