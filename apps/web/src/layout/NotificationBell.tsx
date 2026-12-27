import type { Notification, NotificationType } from '@finance/shared';
import {
  BadgeIndianRupee,
  Bell,
  BellRing,
  ChartPie,
  CircleCheckBig,
  CircleX,
  ClipboardCheck,
  type LucideIcon,
  MessageCircleQuestionMark,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMarkRead, useNotifications } from '../api/notifications';
import { EmptyState, ErrorState, SubmitButton } from '../components/feedback';
import { ListSkeleton } from '../components/list-controls';
import { SidePanel } from '../components/SidePanel';
import { formatDateTime } from '../lib/format';

const LOOKS: Record<NotificationType, { icon: LucideIcon; style: string }> = {
  APPROVAL_NEEDED: { icon: ClipboardCheck, style: 'bg-plum-50 text-plum-700' },
  INFO_REQUESTED: { icon: MessageCircleQuestionMark, style: 'bg-marigold-50 text-marigold-700' },
  EXPENSE_APPROVED: { icon: CircleCheckBig, style: 'bg-peacock-50 text-peacock-800' },
  EXPENSE_PAID: { icon: BadgeIndianRupee, style: 'bg-marigold-50 text-marigold-700' },
  EXPENSE_REJECTED: { icon: CircleX, style: 'bg-coral-50 text-coral-700' },
  BUDGET_ALERT: { icon: ChartPie, style: 'bg-coral-50 text-coral-700' },
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const notifications = useNotifications();
  const markRead = useMarkRead();
  const unread = notifications.data?.unread ?? 0;

  return (
    <>
      <button
        type="button"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative flex size-11 shrink-0 items-center justify-center rounded-xl transition hover:bg-white/10"
        onClick={() => setOpen(true)}
      >
        <Bell aria-hidden size={20} />
        {unread > 0 && (
          <span
            key={unread}
            aria-hidden
            className="absolute top-1 right-0.5 flex h-5 min-w-5 animate-enter items-center justify-center rounded-full bg-coral-500 px-1 text-[11px] font-bold text-ink-950"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <SidePanel
        open={open}
        onClose={() => setOpen(false)}
        title="Notifications"
        description="Your most recent updates. We email these to you as well."
      >
        {notifications.isError ? (
          <ErrorState error={notifications.error} onRetry={() => void notifications.refetch()} />
        ) : !notifications.data ? (
          <ListSkeleton />
        ) : notifications.data.items.length === 0 ? (
          <EmptyState
            icon={BellRing}
            title="Nothing new"
            text="You will hear about approvals, decisions and payments here."
          />
        ) : (
          <>
            {unread > 0 && (
              <SubmitButton
                type="button"
                className="btn-secondary mb-4"
                pending={markRead.isPending}
                onClick={() => markRead.mutate(undefined)}
              >
                Mark all as read
              </SubmitButton>
            )}
            <ul className="space-y-2">
              {notifications.data.items.map((item) => (
                <NotificationRow
                  key={item.id}
                  item={item}
                  onOpen={() => {
                    setOpen(false);
                    if (!item.read) markRead.mutate(item.id);
                  }}
                />
              ))}
            </ul>
          </>
        )}
      </SidePanel>
    </>
  );
}

function NotificationRow({ item, onOpen }: { item: Notification; onOpen: () => void }) {
  const navigate = useNavigate();
  const { icon: Icon, style } = LOOKS[item.type];
  return (
    <li>
      <button
        type="button"
        className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition hover:border-peacock-400 hover:bg-peacock-50 ${item.read ? 'border-ink-100' : 'border-peacock-200 bg-peacock-50/50'}`}
        onClick={() => {
          onOpen();
          if (item.link) void navigate(item.link);
        }}
      >
        <span
          aria-hidden
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${style}`}
        >
          <Icon size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block ${item.read ? 'font-semibold' : 'font-bold'}`}>
            {!item.read && <span className="sr-only">Unread: </span>}
            {item.title}
          </span>
          <span className="line-clamp-2 break-words text-ink-600">{item.body}</span>
          <span className="mt-1 block text-xs text-ink-600">{formatDateTime(item.createdAt)}</span>
        </span>
        {!item.read && (
          <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full bg-coral-500" />
        )}
      </button>
    </li>
  );
}
