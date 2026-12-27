import type { NotificationList } from '@finance/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';

export const NOTIFICATIONS_KEY = 'notifications';

export function useNotifications() {
  return useQuery({
    queryKey: [NOTIFICATIONS_KEY],
    queryFn: () => api<NotificationList>('/notifications'),
    refetchInterval: 30_000,
  });
}

/** Call with an id to mark one as read, or without one to mark them all. */
export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id?: string) =>
      api<void>(id ? `/notifications/${id}/read` : '/notifications/read', { method: 'POST' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [NOTIFICATIONS_KEY] }),
  });
}
