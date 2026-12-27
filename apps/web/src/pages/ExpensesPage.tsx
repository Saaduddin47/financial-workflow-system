import { type ExpenseListItem, formatMoney } from '@finance/shared';
import { Flag, Paperclip, Plus, ReceiptText } from 'lucide-react';
import { motion } from 'motion/react';
import { Link, useNavigate } from 'react-router-dom';
import { useCategories, useExpenses } from '../api/expenses';
import { useCurrentUser } from '../auth/auth-context';
import { CategoryIcon, ExpenseStatusBadge } from '../components/expense-ui';
import { EmptyState, ErrorState, PageHeader } from '../components/feedback';
import { ListSkeleton, Pager, SearchBox } from '../components/list-controls';
import { SidePanel } from '../components/SidePanel';
import { formatDate } from '../lib/format';
import { useFilters } from '../lib/use-filters';
import { ExpenseForm } from './ExpenseForm';

const PAGE_SIZE = 10;

export function ExpensesPage() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const { params, page, setFilter, search, setSearch } = useFilters();
  const canSeeOthers = user.role !== 'EMPLOYEE';
  const scope = canSeeOthers && params.get('scope') === 'others' ? 'others' : 'mine';
  const status = params.get('status');
  const categories = useCategories();
  const expenses = useExpenses({
    scope,
    search: params.get('search') ?? undefined,
    status: scope === 'mine' && (status === 'DRAFT' || status === 'SUBMITTED') ? status : undefined,
    categoryId: params.get('category') ?? undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const tabs = [
    { value: 'mine', label: 'My expenses' },
    { value: 'others', label: user.role === 'MANAGER' ? 'My team' : 'Everyone else' },
  ];
  const filtered = ['search', 'status', 'category'].some((name) => params.get(name));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description="Claims, receipts and where each one stands."
        action={
          <button type="button" className="btn-primary" onClick={() => setFilter('new', '1')}>
            <Plus aria-hidden size={18} />
            New expense
          </button>
        }
      />

      {canSeeOthers && (
        <div
          role="group"
          aria-label="Whose expenses"
          className="inline-flex rounded-xl bg-ink-100 p-1"
        >
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              aria-pressed={scope === tab.value}
              onClick={() => setFilter('scope', tab.value === 'mine' ? '' : tab.value)}
              className={`relative min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${scope === tab.value ? 'text-ink-950' : 'text-ink-600 hover:text-ink-950'}`}
            >
              {scope === tab.value && (
                <motion.span
                  layoutId="expense-tab"
                  className="absolute inset-0 rounded-lg bg-white shadow-soft"
                  transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                />
              )}
              <span className="relative">{tab.label}</span>
            </button>
          ))}
        </div>
      )}

      <section className="card p-0! sm:p-0!">
        <div className="grid gap-3 border-b border-ink-100 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_repeat(2,12rem)]">
          <SearchBox
            label="Search expenses"
            placeholder={scope === 'mine' ? 'Merchant or number' : 'Merchant, person or number'}
            value={search}
            onChange={setSearch}
          />
          <select
            aria-label="Filter by category"
            className="field mt-0!"
            value={params.get('category') ?? ''}
            onChange={(event) => setFilter('category', event.target.value)}
          >
            <option value="">All categories</option>
            {categories.data?.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          {scope === 'mine' && (
            <select
              aria-label="Filter by status"
              className="field mt-0!"
              value={status ?? ''}
              onChange={(event) => setFilter('status', event.target.value)}
            >
              <option value="">Any status</option>
              <option value="DRAFT">Draft</option>
              <option value="SUBMITTED">Submitted</option>
            </select>
          )}
        </div>

        {expenses.isError ? (
          <ErrorState error={expenses.error} onRetry={() => void expenses.refetch()} />
        ) : !expenses.data ? (
          <ListSkeleton />
        ) : expenses.data.items.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title={filtered ? 'Nothing matches' : 'No expenses yet'}
            text={
              filtered
                ? 'Try a different search, or clear one of the filters.'
                : scope === 'mine'
                  ? 'Add your first expense and attach the receipt.'
                  : 'Submitted expenses will appear here.'
            }
          />
        ) : (
          <ul
            className={`divide-y divide-ink-100 transition-opacity ${expenses.isPlaceholderData ? 'opacity-50' : ''}`}
          >
            {expenses.data.items.map((expense) => (
              <ExpenseRow key={expense.id} expense={expense} showPerson={scope === 'others'} />
            ))}
          </ul>
        )}

        {expenses.data && expenses.data.total > 0 && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={expenses.data.total}
            noun={['expense', 'expenses']}
            onPage={(next) => setFilter('page', String(next))}
          />
        )}
      </section>

      <SidePanel
        open={params.get('new') === '1'}
        onClose={() => setFilter('new', '')}
        title="New expense"
        description="Saved as a draft. You add receipts and submit on the next screen."
      >
        <ExpenseForm
          onSaved={(expense) => void navigate(`/expenses/${expense.id}`, { replace: true })}
          onCancel={() => setFilter('new', '')}
        />
      </SidePanel>
    </div>
  );
}

function ExpenseRow({ expense, showPerson }: { expense: ExpenseListItem; showPerson: boolean }) {
  const { documentCount, flagCount } = expense;
  return (
    <li>
      <Link
        to={`/expenses/${expense.id}`}
        className="group flex items-center gap-3 p-4 transition hover:bg-peacock-50/60 sm:gap-4"
      >
        <CategoryIcon name={expense.category.name} />
        <span className="min-w-0 flex-1 text-sm">
          <span className="block truncate font-semibold group-hover:text-peacock-700">
            {expense.merchant}
          </span>
          <span className="block truncate text-ink-600">
            {showPerson && `${expense.submitter.fullName} · `}
            {formatDate(expense.expenseDate)}
            <span className="hidden sm:inline">
              {' '}
              · {expense.category.name} · {expense.number}
            </span>
          </span>
        </span>
        <span className="hidden items-center gap-4 text-xs font-semibold text-ink-600 md:flex">
          {documentCount > 0 && (
            <span className="flex items-center gap-1">
              <Paperclip aria-hidden size={14} />
              {documentCount}
              <span className="sr-only">{documentCount === 1 ? 'document' : 'documents'}</span>
            </span>
          )}
          {flagCount > 0 && (
            <span className="flex items-center gap-1 text-coral-700">
              <Flag aria-hidden size={14} />
              {flagCount} {flagCount === 1 ? 'flag' : 'flags'}
            </span>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row-reverse sm:items-center sm:gap-4">
          <span className="font-bold tabular-nums sm:min-w-28 sm:text-right">
            {formatMoney(expense.amount)}
          </span>
          <ExpenseStatusBadge status={expense.status} />
        </span>
      </Link>
    </li>
  );
}
