import { type DepartmentSummary, formatMoney, formatPeriod, periodStart } from '@finance/shared';
import { ChartNoAxesColumn, Pencil, Plus, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useDepartmentBudget, useRemoveBudget } from '../api/budgets';
import { useCurrentUser } from '../auth/auth-context';
import { Aurora } from '../components/Aurora';
import {
  BudgetGauge,
  leftText,
  PeriodPicker,
  SpendingBar,
  usedText,
} from '../components/budget-ui';
import { BarList } from '../components/charts';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { BackLink, DetailSkeleton } from '../components/detail-page';
import { EmptyState, ErrorState } from '../components/feedback';
import { FINANCE_ROLES } from '../layout/nav-items';
import { usePeriod } from '../lib/use-period';
import { BudgetPanel } from './BudgetForm';

export function DepartmentBudgetPage() {
  const { id = '' } = useParams();
  const canEdit = FINANCE_ROLES.includes(useCurrentUser().role);
  const period = usePeriod();
  const { query } = period;
  const summary = useDepartmentBudget(id, query);
  const remove = useRemoveBudget();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const name = formatPeriod(query.date, query.period);

  if (summary.isError) {
    return (
      <div className="space-y-4">
        <BackLink to="/budgets" label="Budgets" />
        <div className="card">
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
        </div>
      </div>
    );
  }

  const { data } = summary;
  // While another period loads, the old amounts are still on screen and must not be edited.
  const editable = canEdit && data?.department.isActive && !summary.isPlaceholderData;
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <BackLink to={`/budgets?period=${query.period}&date=${query.date}`} label="Budgets" />
        <PeriodPicker period={period} />
      </div>
      {!data ? (
        <DetailSkeleton />
      ) : (
        <div
          className={`space-y-6 transition-opacity ${summary.isPlaceholderData ? 'opacity-50' : ''}`}
        >
          <section className="surface-ink rounded-3xl p-6 shadow-lift sm:p-8">
            <Aurora />
            <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight break-words sm:text-3xl">
                  {data.department.name}
                </h1>
                <p className="mt-5 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                  {data.budget
                    ? leftText(data.budget.amount, data.spending)
                    : `${usedText(data.spending)} used`}
                </p>
                <p className="mt-1 text-peacock-200">
                  {data.budget
                    ? `${usedText(data.spending)} of ${formatMoney(data.budget.amount)} used`
                    : 'No budget is set for this period'}
                </p>
                {editable && (
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setEditing(true)}
                    >
                      {data.budget ? (
                        <Pencil aria-hidden size={16} />
                      ) : (
                        <Plus aria-hidden size={16} />
                      )}
                      {data.budget ? 'Change budget' : 'Set budget'}
                    </button>
                    {data.budget && (
                      <button
                        type="button"
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition hover:bg-white/10"
                        onClick={() => setRemoving(true)}
                      >
                        <Trash2 aria-hidden size={16} />
                        Remove
                      </button>
                    )}
                  </div>
                )}
              </div>
              {data.budget && (
                <BudgetGauge percent={data.budget.percentUsed} state={data.budget.state} />
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="card">
              <h2 className="mb-5 font-bold">Where the money stands</h2>
              <SpendingBar spending={data.spending} budget={data.budget} />
              {data.budget && (
                <p className="mt-5 border-t border-ink-100 pt-4 text-sm text-ink-600">
                  The yellow line is the warning level of {data.budget.warnAt}%. Money in review
                  does not count until it is approved.
                </p>
              )}
            </section>
            <section className="card">
              <h2 className="mb-5 font-bold">What it was spent on</h2>
              {data.byCategory.length === 0 ? (
                <p className="text-sm text-ink-600">Nothing was approved for {name} yet.</p>
              ) : (
                <BarList
                  items={data.byCategory.map((row) => ({
                    id: row.name,
                    label: row.name,
                    value: Number(row.amount),
                    display: formatMoney(row.amount),
                  }))}
                />
              )}
            </section>
          </div>
          <YearChart summary={data} />
        </div>
      )}

      <BudgetPanel open={editing} onClose={() => setEditing(false)} item={data} query={query} />
      <ConfirmDialog
        open={removing}
        onClose={() => {
          setRemoving(false);
          remove.reset();
        }}
        onConfirm={() => {
          if (!data?.budget) return;
          remove.mutate(data.budget.id, {
            onSuccess: () => {
              toast.success(`Budget for ${name} removed`);
              setRemoving(false);
            },
          });
        }}
        title="Remove this budget?"
        text={`${data?.department.name ?? 'The department'} will have no limit or alerts for ${name}. Its expenses stay as they are.`}
        confirmLabel="Remove"
        pending={remove.isPending}
        error={remove.error}
      />
    </div>
  );
}

const shortMonth = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });

function YearChart({
  summary: { department, months, period, start },
}: {
  summary: DepartmentSummary;
}) {
  const max = Math.max(0, ...months.flatMap(({ spent, budget }) => [+spent, Number(budget)]));
  const year = months[0]?.start.slice(0, 4);
  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="font-bold">Month by month in {year}</h2>
        <p className="flex items-center gap-2 text-xs text-ink-600">
          <span aria-hidden className="h-0.5 w-5 rounded-full bg-coral-500" />
          Monthly budget
        </p>
      </div>
      {max === 0 ? (
        <EmptyState
          icon={ChartNoAxesColumn}
          title="Nothing to compare yet"
          text="Approved spending and monthly budgets for this year appear here."
        />
      ) : (
        <ol className="mt-6 flex gap-1 sm:gap-3">
          {months.map((month, index) => {
            const name = formatPeriod(month.start, 'MONTH');
            const over = month.budget !== null && +month.spent > +month.budget;
            const selected = periodStart(month.start, period) === start;
            const text = `${name}: ${formatMoney(month.spent)} used, ${month.budget ? `budget ${formatMoney(month.budget)}` : 'no budget'}`;
            return (
              <li key={month.start} className="min-w-0 flex-1">
                <Link
                  to={`/budgets/${department.id}?period=MONTH&date=${month.start}`}
                  replace
                  preventScrollReset
                  aria-label={text}
                  title={text}
                  className="group block"
                >
                  <span
                    className={`relative flex h-44 items-end overflow-hidden rounded-lg transition-colors group-hover:bg-peacock-50 sm:rounded-xl ${selected ? 'bg-peacock-50' : 'bg-ink-50'}`}
                  >
                    <motion.span
                      className={`w-full rounded-t-md bg-linear-to-t ${over ? 'from-coral-500 to-[#ffb59f]' : 'from-peacock-700 to-peacock-400'}`}
                      initial={{ height: 0 }}
                      animate={{ height: `${(+month.spent / max) * 95}%` }}
                      transition={{ duration: 0.7, delay: index * 0.04, ease: 'easeOut' }}
                    />
                    {month.budget && (
                      <span
                        className="absolute inset-x-0 h-0.5 bg-coral-500"
                        style={{ bottom: `${(+month.budget / max) * 95}%` }}
                      />
                    )}
                  </span>
                  <span
                    className={`mt-2 block text-center text-[10px] sm:text-xs ${selected ? 'font-bold text-peacock-800' : 'text-ink-600'}`}
                  >
                    {shortMonth.format(new Date(month.start))}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
