import { formatMoney, type Reimbursement } from '@finance/shared';
import { HandCoins } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useReimbursements, useReimbursementSummary } from '../api/finance';
import { Aurora } from '../components/Aurora';
import { CategoryIcon } from '../components/expense-ui';
import { EmptyState, ErrorState } from '../components/feedback';
import { paidText, PaymentProgress } from '../components/finance-ui';
import { ListSkeleton, Pager } from '../components/list-controls';
import { formatDateTime } from '../lib/format';
import { useFilters } from '../lib/use-filters';

const PAGE_SIZE = 10;

export function ReimbursementsPage() {
  const { page, setFilter } = useFilters();
  const summary = useReimbursementSummary();
  const reimbursements = useReimbursements({ page, pageSize: PAGE_SIZE });

  return (
    <div className="space-y-6">
      <section className="surface-ink rounded-3xl p-6 shadow-lift sm:p-8">
        <Aurora />
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Your reimbursements</h1>
        <p className="mt-1 text-peacock-200">Money the company owes you, and what it has paid.</p>
        <dl className="mt-6 grid gap-5 sm:grid-cols-2">
          {(
            [
              ['On its way to you', summary.data?.toCome],
              ['Paid to you this year', summary.data?.paidThisYear],
            ] as const
          ).map(([label, amount]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="mt-1 text-sm text-white/80">{label}</dt>
              <dd className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                {amount === undefined ? '…' : formatMoney(amount)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card p-0! sm:p-0!">
        {reimbursements.isError ? (
          <ErrorState error={reimbursements.error} onRetry={() => void reimbursements.refetch()} />
        ) : !reimbursements.data ? (
          <ListSkeleton />
        ) : reimbursements.data.items.length === 0 ? (
          <EmptyState
            icon={HandCoins}
            title="No reimbursements yet"
            text="Once an expense is approved, you can follow its payment here."
          />
        ) : (
          <ul
            className={`divide-y divide-ink-100 transition-opacity ${reimbursements.isPlaceholderData ? 'opacity-50' : ''}`}
          >
            {reimbursements.data.items.map((item) => (
              <ReimbursementRow key={item.id} item={item} />
            ))}
          </ul>
        )}
        {reimbursements.data && reimbursements.data.total > 0 && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={reimbursements.data.total}
            noun={['reimbursement', 'reimbursements']}
            onPage={(next) => setFilter('page', String(next))}
          />
        )}
      </section>
    </div>
  );
}

function ReimbursementRow({ item }: { item: Reimbursement }) {
  return (
    <li>
      <Link
        to={`/expenses/${item.expense.id}`}
        className="group grid grid-cols-1 gap-5 p-4 transition hover:bg-peacock-50/60 sm:p-5 lg:grid-cols-[1fr_20rem] lg:items-center"
      >
        <span className="flex min-w-0 items-start gap-3 sm:gap-4">
          <CategoryIcon name={item.expense.category} />
          <span className="min-w-0 flex-1 text-sm">
            <span className="block truncate font-semibold group-hover:text-peacock-700">
              {item.expense.merchant}
            </span>
            <span className="block text-ink-600">
              {item.expense.number} · Approved {formatDateTime(item.approvedAt)}
            </span>
            {item.status === 'PAID' && (
              <span className="mt-0.5 block font-medium break-words text-peacock-800">
                {paidText(item)}
              </span>
            )}
          </span>
          <span className="shrink-0 font-bold tabular-nums sm:text-lg">
            {formatMoney(item.amount)}
          </span>
        </span>
        <PaymentProgress status={item.status} />
      </Link>
    </li>
  );
}
