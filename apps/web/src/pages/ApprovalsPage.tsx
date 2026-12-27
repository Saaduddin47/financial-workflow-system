import { type ApprovalItem, formatMoney } from '@finance/shared';
import { ArrowRight, CircleCheckBig, Clock, Flag, History, Paperclip } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApprovals } from '../api/approvals';
import { Avatar } from '../components/Avatar';
import { CategoryIcon } from '../components/expense-ui';
import { EmptyState, ErrorState, PageHeader } from '../components/feedback';
import { Pager, Tabs } from '../components/list-controls';
import { formatDateTime, formatDue } from '../lib/format';
import { APPROVAL_LEVEL_LABELS } from '../lib/labels';
import { useFilters } from '../lib/use-filters';

const PAGE_SIZE = 12;

const TABS = [
  { value: 'waiting', label: 'Waiting for you' },
  { value: 'decided', label: 'Decided by you' },
];

export function ApprovalsPage() {
  const { params, page, setFilter } = useFilters();
  const view = params.get('view') === 'decided' ? 'decided' : 'waiting';
  const approvals = useApprovals({ view, page, pageSize: PAGE_SIZE });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approvals"
        description="Review what your colleagues have spent, nearest deadline first."
      />
      <Tabs
        id="approval-tab"
        label="Which approvals"
        tabs={TABS}
        value={view}
        onChange={(value) => setFilter('view', value === 'waiting' ? '' : value)}
      />

      {approvals.isError ? (
        <div className="card">
          <ErrorState error={approvals.error} onRetry={() => void approvals.refetch()} />
        </div>
      ) : !approvals.data ? (
        <div role="status" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <span className="sr-only">Loading…</span>
          {[0, 1, 2].map((key) => (
            <div key={key} className="skeleton h-56 rounded-2xl" />
          ))}
        </div>
      ) : approvals.data.items.length === 0 ? (
        <div className="card">
          {view === 'waiting' ? (
            <EmptyState
              icon={CircleCheckBig}
              title="You are all caught up"
              text="New requests appear here, and we email you when one arrives."
            />
          ) : (
            <EmptyState
              icon={History}
              title="No decisions yet"
              text="Expenses you approve, reject or question are listed here."
            />
          )}
        </div>
      ) : (
        <>
          <ul
            className={`grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${approvals.isPlaceholderData ? 'opacity-50' : ''}`}
          >
            {approvals.data.items.map((item) => (
              <ApprovalCard key={item.stepId} item={item} />
            ))}
          </ul>
          {approvals.data.total > PAGE_SIZE && (
            <div className="card p-0! *:border-t-0">
              <Pager
                page={page}
                pageSize={PAGE_SIZE}
                total={approvals.data.total}
                noun={['approval', 'approvals']}
                onPage={(next) => setFilter('page', String(next))}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ApprovalCard({ item }: { item: ApprovalItem }) {
  const { expense } = item;
  return (
    <li>
      <Link
        to={`/expenses/${expense.id}`}
        state={{ from: 'approvals' }}
        className="group card flex h-full flex-col transition duration-300 hover:-translate-y-1 hover:border-peacock-400 hover:shadow-lift"
      >
        <span className="flex items-start gap-3">
          <CategoryIcon name={expense.category.name} />
          <span className="min-w-0 flex-1 text-sm">
            <span className="block truncate font-bold">{expense.merchant}</span>
            <span className="block truncate text-ink-600">
              {expense.number} · {expense.category.name}
            </span>
          </span>
        </span>
        <span className="mt-4 text-2xl font-bold tracking-tight tabular-nums">
          {formatMoney(expense.amount)}
        </span>
        <span className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
          <Outcome item={item} />
          {expense.flagCount > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-coral-50 px-2.5 py-1 text-coral-700">
              <Flag aria-hidden size={13} />
              {expense.flagCount} {expense.flagCount === 1 ? 'flag' : 'flags'}
            </span>
          )}
          <span className="flex items-center gap-1 rounded-full bg-ink-50 px-2.5 py-1 text-ink-600">
            <Paperclip aria-hidden size={13} />
            {expense.documentCount} {expense.documentCount === 1 ? 'document' : 'documents'}
          </span>
        </span>
        <span className="mt-auto flex items-center gap-3 pt-5 text-sm">
          <Avatar name={expense.submitter.fullName} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{expense.submitter.fullName}</span>
            <span className="block truncate text-xs text-ink-600">
              {item.decidedAt
                ? `You decided on ${formatDateTime(item.decidedAt)}`
                : `${APPROVAL_LEVEL_LABELS[item.level]} approval`}
            </span>
          </span>
          <ArrowRight
            aria-hidden
            size={18}
            className="shrink-0 text-peacock-700 transition-transform group-hover:translate-x-1"
          />
        </span>
      </Link>
    </li>
  );
}

function Outcome({ item }: { item: ApprovalItem }) {
  const chip = 'flex items-center gap-1 rounded-full px-2.5 py-1';
  if (item.status === 'APPROVED') {
    return <span className={`${chip} bg-peacock-50 text-peacock-800`}>You approved</span>;
  }
  if (item.status === 'REJECTED') {
    return <span className={`${chip} bg-coral-50 text-coral-700`}>You rejected</span>;
  }
  if (item.status === 'INFO_REQUESTED') {
    return <span className={`${chip} bg-marigold-50 text-marigold-700`}>You asked a question</span>;
  }
  if (!item.dueAt) return null;
  const due = formatDue(item.dueAt);
  const urgent = due.overdue || item.escalated;
  return (
    <span
      className={`${chip} ${urgent ? 'bg-coral-700 text-white' : 'bg-marigold-50 text-marigold-700'}`}
    >
      <Clock aria-hidden size={13} />
      {item.escalated ? `Escalated · ${due.text}` : due.text}
    </span>
  );
}
