import {
  type BudgetOverview,
  type BudgetQuery,
  type DepartmentBudget,
  formatMoney,
} from '@finance/shared';
import { ArrowRight, ChartPie, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useBudgets } from '../api/budgets';
import { useCurrentUser } from '../auth/auth-context';
import { Aurora } from '../components/Aurora';
import {
  BudgetGauge,
  BudgetStateBadge,
  leftText,
  PeriodPicker,
  SpendingBar,
  usedText,
} from '../components/budget-ui';
import { DetailSkeleton } from '../components/detail-page';
import { EmptyState, ErrorState } from '../components/feedback';
import { FINANCE_ROLES } from '../layout/nav-items';
import { TONES } from '../lib/tones';
import { usePeriod } from '../lib/use-period';
import { BudgetPanel } from './BudgetForm';

const ACCENTS = { OK: TONES.peacock, WARNING: TONES.marigold, FULL: TONES.coral };

export function BudgetsPage() {
  const canEdit = FINANCE_ROLES.includes(useCurrentUser().role);
  const period = usePeriod();
  const budgets = useBudgets(period.query);
  const [editing, setEditing] = useState<{ open: boolean; item?: DepartmentBudget }>({
    open: false,
  });

  // The fullest budgets need attention first, and departments without one come last.
  const departments = budgets.data?.departments.toSorted(
    (a, b) => (b.budget?.percentUsed ?? -1) - (a.budget?.percentUsed ?? -1),
  );

  return (
    <div className="space-y-6">
      <PeriodPicker period={period} />
      {budgets.isError ? (
        <div className="card">
          <ErrorState error={budgets.error} onRetry={() => void budgets.refetch()} />
        </div>
      ) : !budgets.data || !departments ? (
        <DetailSkeleton />
      ) : (
        <div
          className={`space-y-6 transition-opacity ${budgets.isPlaceholderData ? 'opacity-50' : ''}`}
        >
          <Total overview={budgets.data} />
          {departments.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={ChartPie}
                title="No departments to show"
                text="Budgets appear here for your department and the ones that report to you."
              />
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {departments.map((item) => (
                <DepartmentCard
                  key={item.department.id}
                  item={item}
                  query={period.query}
                  onEdit={
                    canEdit && item.department.isActive && !budgets.isPlaceholderData
                      ? () => setEditing({ open: true, item })
                      : undefined
                  }
                />
              ))}
            </ul>
          )}
        </div>
      )}
      <BudgetPanel
        open={editing.open}
        onClose={() => setEditing((current) => ({ ...current, open: false }))}
        item={editing.item}
        query={period.query}
      />
    </div>
  );
}

function Total({ overview: { total, withoutBudget } }: { overview: BudgetOverview }) {
  const hasBudget = Number(total.amount) > 0;
  return (
    <section className="surface-ink rounded-3xl p-6 shadow-lift sm:p-8">
      <Aurora />
      <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Budgets</h1>
          <p className="mt-1 text-peacock-200">
            What each department may spend, and what it has used so far.
          </p>
          <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-5">
            {(
              [
                ['Used', usedText(total)],
                ['Total budget', formatMoney(total.amount)],
                ['Waiting for approval', formatMoney(total.inReview)],
              ] as const
            ).map(([label, amount]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="mt-1 text-sm text-white/80">{label}</dt>
                <dd className="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                  {amount}
                </dd>
              </div>
            ))}
          </dl>
          {Number(withoutBudget) > 0 && (
            <p className="mt-5 text-sm text-white/80">
              Departments without a budget spent another {formatMoney(withoutBudget)}.
            </p>
          )}
        </div>
        {hasBudget && (
          <BudgetGauge
            percent={total.percentUsed}
            state={total.percentUsed >= 100 ? 'FULL' : total.percentUsed >= 80 ? 'WARNING' : 'OK'}
          />
        )}
      </div>
    </section>
  );
}

function DepartmentCard({
  item: { department, budget, spending },
  query,
  onEdit,
}: {
  item: DepartmentBudget;
  query: BudgetQuery;
  onEdit?: () => void;
}) {
  return (
    <li className="card relative flex flex-col overflow-hidden transition duration-300 hover:-translate-y-1 hover:shadow-lift">
      <span
        aria-hidden
        className={`absolute inset-x-0 top-0 h-1.5 bg-linear-to-r ${budget ? ACCENTS[budget.state] : 'from-ink-200 to-ink-100'}`}
      />
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 text-lg font-bold break-words">{department.name}</h2>
        {budget && <BudgetStateBadge state={budget.state} />}
      </div>
      <div className="mt-2 mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <p>
          <span className="text-3xl font-bold tracking-tight tabular-nums">
            {budget ? `${budget.percentUsed}%` : usedText(spending)}
          </span>{' '}
          <span className="text-sm text-ink-600">
            {budget ? `of ${formatMoney(budget.amount)}` : 'used, with no budget set'}
          </span>
        </p>
        {budget && (
          <p className="text-sm font-bold tabular-nums">{leftText(budget.amount, spending)}</p>
        )}
      </div>
      <SpendingBar spending={spending} budget={budget} />
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
        <Link
          to={`/budgets/${department.id}?period=${query.period}&date=${query.date}`}
          aria-label={`${department.name} summary`}
          className="group inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-peacock-700 hover:underline"
        >
          See summary
          <ArrowRight
            aria-hidden
            size={16}
            className="transition-transform group-hover:translate-x-1"
          />
        </Link>
        {onEdit && (
          <button
            type="button"
            aria-label={`${budget ? 'Change' : 'Set'} the budget for ${department.name}`}
            className={budget ? 'btn-secondary' : 'btn-primary'}
            onClick={onEdit}
          >
            {budget ? <Pencil aria-hidden size={16} /> : <Plus aria-hidden size={16} />}
            {budget ? 'Change' : 'Set budget'}
          </button>
        )}
      </div>
    </li>
  );
}
