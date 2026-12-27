import { type Dashboard, formatMoney, formatPeriod } from '@finance/shared';
import {
  ArrowRight,
  ChartNoAxesColumn,
  Hourglass,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { useDashboard } from '../api/reports';
import { BarList, StatCard } from '../components/charts';
import { EmptyState, ErrorState } from '../components/feedback';

/** What the departments a reviewer may see have spent. */
export function SpendingOverview() {
  const dashboard = useDashboard();
  if (dashboard.isError) {
    return (
      <div className="card">
        <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
      </div>
    );
  }
  if (!dashboard.data) {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">Loading…</span>
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((key) => (
            <div key={key} className="skeleton h-40 rounded-2xl" />
          ))}
        </div>
        <div className="skeleton h-80 rounded-2xl" />
      </div>
    );
  }

  const { data } = dashboard;
  const year = data.months.at(-1)?.start.slice(0, 4);
  return (
    <section aria-labelledby="spending-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="spending-title" className="text-lg font-bold">
          Department spending
        </h2>
        <Link
          to="/reports"
          className="group inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-peacock-700"
        >
          All reports
          <ArrowRight
            aria-hidden
            size={16}
            className="transition-transform group-hover:translate-x-1"
          />
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={Number(data.thisMonth) > Number(data.lastMonth) ? TrendingUp : TrendingDown}
          label={`Approved this month (${formatMoney(data.lastMonth)} last month)`}
          value={formatMoney(data.thisMonth)}
          tone="peacock"
        />
        <StatCard
          icon={Hourglass}
          label="Waiting for approval"
          value={formatMoney(data.inReview)}
          tone="plum"
        />
        <StatCard
          icon={Wallet}
          label="Approved, not paid yet"
          value={formatMoney(data.approvedUnpaid)}
          tone="marigold"
        />
      </div>
      <MonthsChart months={data.months} />
      {data.departments.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Ranking title={`Top departments in ${year}`} rows={data.departments} />
          <Ranking title={`Top categories in ${year}`} rows={data.categories} />
        </div>
      )}
    </section>
  );
}

function Ranking({ title, rows }: { title: string; rows: Dashboard['departments'] }) {
  return (
    <div className="card">
      <h3 className="mb-5 font-bold">{title}</h3>
      <BarList
        items={rows.map(({ name, amount }) => ({
          id: name,
          label: name,
          value: Number(amount),
          display: formatMoney(amount),
        }))}
      />
    </div>
  );
}

const shortMonth = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });

function MonthsChart({ months }: { months: Dashboard['months'] }) {
  const max = Math.max(...months.map(({ expenses, invoices }) => +expenses + +invoices));
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h3 className="font-bold">The last twelve months</h3>
        <p className="flex gap-4 text-xs text-ink-600">
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-full bg-peacock-600" />
            Expenses
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-full bg-marigold-400" />
            Vendor invoices
          </span>
        </p>
      </div>
      {max === 0 ? (
        <EmptyState
          icon={ChartNoAxesColumn}
          title="Nothing approved yet"
          text="Approved expenses and verified invoices appear here month by month."
        />
      ) : (
        <ol className="mt-6 flex gap-1 sm:gap-3">
          {months.map(({ start, expenses, invoices }, index) => {
            const text = `${formatPeriod(start, 'MONTH')}: ${formatMoney(expenses)} in expenses, ${formatMoney(invoices)} in vendor invoices`;
            return (
              <li key={start} title={text} className="group min-w-0 flex-1">
                <span className="sr-only">{text}</span>
                <span
                  aria-hidden
                  className="flex h-44 flex-col justify-end overflow-hidden rounded-lg bg-ink-50 transition-colors group-hover:bg-peacock-50 sm:rounded-xl"
                >
                  <motion.span
                    className="bg-linear-to-t from-marigold-400 to-[#ffd98a]"
                    initial={{ height: 0 }}
                    animate={{ height: `${(+invoices / max) * 95}%` }}
                    transition={{ duration: 0.7, delay: index * 0.04, ease: 'easeOut' }}
                  />
                  <motion.span
                    className="bg-linear-to-t from-peacock-700 to-peacock-400"
                    initial={{ height: 0 }}
                    animate={{ height: `${(+expenses / max) * 95}%` }}
                    transition={{ duration: 0.7, delay: index * 0.04, ease: 'easeOut' }}
                  />
                </span>
                <span
                  aria-hidden
                  className="mt-2 block text-center text-[10px] text-ink-600 sm:text-xs"
                >
                  {shortMonth.format(new Date(start))}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
