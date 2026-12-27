import {
  companyToday,
  formatMoney,
  periodStart,
  type PolicyPeriod,
  type Report,
  type ReportCell,
  type ReportColumn,
  type ReportFormat,
  type ReportQuery,
  reportQuerySchema,
  type ReportType,
  shiftPeriod,
} from '@finance/shared';
import {
  Building2,
  ChartPie,
  FileSpreadsheet,
  FileText,
  HandCoins,
  LoaderCircle,
  type LucideIcon,
  SearchX,
  UsersRound,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useDepartments } from '../api/people';
import { useExportReport, useReport } from '../api/reports';
import { useCurrentUser } from '../auth/auth-context';
import { EmptyState, ErrorState, PageHeader } from '../components/feedback';
import { SelectField, TextField } from '../components/Field';
import { ListSkeleton } from '../components/list-controls';
import { errorMessage } from '../lib/form';
import { formatDate } from '../lib/format';
import { type Tone, TONES } from '../lib/tones';

const CHOICES: { type: ReportType; label: string; text: string; icon: LucideIcon; tone: Tone }[] = [
  {
    type: 'departments',
    label: 'Departments',
    text: 'Spending of each department',
    icon: Building2,
    tone: 'peacock',
  },
  {
    type: 'employees',
    label: 'Employees',
    text: 'Expenses of each person',
    icon: UsersRound,
    tone: 'marigold',
  },
  {
    type: 'invoices',
    label: 'Invoices',
    text: 'Vendor bills and their status',
    icon: FileText,
    tone: 'plum',
  },
  {
    type: 'reimbursements',
    label: 'Reimbursements',
    text: 'Money paid back to people',
    icon: HandCoins,
    tone: 'coral',
  },
  {
    type: 'budgets',
    label: 'Budget use',
    text: 'Used and left in each budget',
    icon: ChartPie,
    tone: 'peacock',
  },
];

const PRESETS: { label: string; period: PolicyPeriod; back: number }[] = [
  { label: 'This month', period: 'MONTH', back: 0 },
  { label: 'Last month', period: 'MONTH', back: 1 },
  { label: 'This quarter', period: 'QUARTER', back: 0 },
  { label: 'This year', period: 'YEAR', back: 0 },
];

/** Whole periods, because a budget only appears when all of its period is included. */
function presetRange({ period, back }: (typeof PRESETS)[number]): { from: string; to: string } {
  const from = shiftPeriod(periodStart(companyToday(), period), period, -back);
  const next = new Date(`${shiftPeriod(from, period, 1)}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() - 1);
  return { from, to: next.toISOString().slice(0, 10) };
}

export function ReportsPage() {
  const viewer = useCurrentUser();
  const departments = useDepartments();
  const [params, setParams] = useSearchParams();
  const choices = CHOICES.filter(({ type }) => type !== 'invoices' || viewer.role !== 'MANAGER');
  const type = choices.find((choice) => choice.type === params.get('type'))?.type ?? 'departments';

  const range = presetRange(PRESETS[0]!);
  const from = params.get('from') ?? range.from;
  const to = params.get('to') ?? range.to;
  const departmentId = params.get('department') ?? undefined;
  const parsed = reportQuerySchema.safeParse({ from, to, departmentId });
  const problem = (field: string) =>
    parsed.error?.issues.find((issue) => issue.path[0] === field)?.message;
  const report = useReport(type, parsed.data);

  function change(values: Record<string, string>) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(values)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Choose a report and a period, then read it here or take it with you."
      />
      <div
        role="group"
        aria-label="Report"
        className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none"
      >
        {choices.map(({ type: value, label, text, icon: Icon, tone }) => {
          const selected = value === type;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => change({ type: value })}
              className={`relative isolate min-w-0 overflow-hidden rounded-2xl border p-4 text-left transition duration-300 hover:-translate-y-1 hover:shadow-lift ${selected ? 'border-transparent text-white shadow-lift' : 'border-ink-100 bg-white shadow-soft'}`}
            >
              {selected && (
                <motion.span
                  layoutId="report-choice"
                  className="absolute inset-0 -z-10 bg-linear-to-br from-ink-950 via-ink-900 to-peacock-800"
                  transition={{ type: 'spring', stiffness: 350, damping: 34 }}
                />
              )}
              <span
                aria-hidden
                className={`flex size-10 items-center justify-center rounded-xl bg-linear-to-br text-ink-950 ${TONES[tone]}`}
              >
                <Icon size={18} />
              </span>
              <span className="mt-3 block truncate text-sm font-bold sm:text-base">{label}</span>
              <span
                className={`hidden text-xs sm:block ${selected ? 'text-peacock-200' : 'text-ink-600'}`}
              >
                {text}
              </span>
            </button>
          );
        })}
      </div>

      <section className="card space-y-4">
        <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => {
            const dates = presetRange(preset);
            const selected = dates.from === from && dates.to === to;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={selected}
                onClick={() => change(dates)}
                className={`min-h-11 rounded-xl px-4 text-sm font-semibold transition ${selected ? 'bg-peacock-700 text-white' : 'bg-ink-50 text-ink-900 hover:bg-peacock-50'}`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <TextField
            label="From"
            type="date"
            value={from}
            error={problem('from')}
            onChange={(event) => change({ from: event.target.value })}
          />
          <TextField
            label="To"
            type="date"
            value={to}
            error={problem('to')}
            onChange={(event) => change({ to: event.target.value })}
          />
          <SelectField
            label="Department"
            value={departmentId ?? ''}
            error={problem('departmentId')}
            onChange={(event) => change({ department: event.target.value })}
          >
            <option value="">
              {viewer.role === 'MANAGER' ? 'All your departments' : 'All departments'}
            </option>
            {departments.data?.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
        </div>
      </section>

      {parsed.data && (
        <section className="card p-0! sm:p-0!">
          {report.isError ? (
            <ErrorState error={report.error} onRetry={() => void report.refetch()} />
          ) : !report.data ? (
            <ListSkeleton />
          ) : (
            <div
              className={`transition-opacity ${report.isPlaceholderData ? 'pointer-events-none opacity-50' : ''}`}
            >
              <ReportView report={report.data} query={parsed.data} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function ReportView({ report, query }: { report: Report; query: ReportQuery }) {
  const { rows, rowCount } = report;
  return (
    <>
      <div className="flex flex-col gap-4 border-b border-ink-100 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">{report.title}</h2>
          <p className="mt-1 text-sm text-ink-600">
            {formatDate(report.from)} to {formatDate(report.to)}
            {report.department && ` · ${report.department}`}
          </p>
          <p className="text-sm text-ink-600">{report.description}</p>
        </div>
        {rowCount > 0 && (
          <div className="flex shrink-0 gap-2">
            <ExportButton report={report} query={query} format="pdf" />
            <ExportButton report={report} query={query} format="xlsx" />
          </div>
        )}
      </div>
      {rowCount === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Nothing in this period"
          text="Choose other dates, or include all departments."
        />
      ) : (
        <>
          <ReportTable report={report} />
          <ReportCards report={report} />
          <p className="border-t border-ink-100 p-4 text-sm text-ink-600 sm:px-6">
            {rows.length < rowCount
              ? `The first ${rows.length} of ${rowCount} rows. Exports and totals include all of them.`
              : `${rowCount} ${rowCount === 1 ? 'row' : 'rows'}`}
          </p>
        </>
      )}
    </>
  );
}

const FORMATS: Record<ReportFormat, { label: string; icon: LucideIcon; style: string }> = {
  pdf: { label: 'PDF', icon: FileText, style: 'btn-secondary' },
  xlsx: { label: 'Excel', icon: FileSpreadsheet, style: 'btn-primary' },
};

function ExportButton({
  report,
  query,
  format,
}: {
  report: Report;
  query: ReportQuery;
  format: ReportFormat;
}) {
  const { label, icon: Icon, style } = FORMATS[format];
  const save = useExportReport();
  return (
    <button
      type="button"
      className={`${style} flex-1 lg:flex-none`}
      disabled={save.isPending}
      onClick={() =>
        save.mutate(
          { type: report.type, query, format },
          {
            onSuccess: () => toast.success(`${report.title} saved as ${label}`),
            onError: (error) => toast.error(errorMessage(error)),
          },
        )
      }
    >
      {save.isPending ? (
        <LoaderCircle aria-hidden size={16} className="animate-spin" />
      ) : (
        <Icon aria-hidden size={16} />
      )}
      {label}
    </button>
  );
}

const isNumeric = ({ type }: ReportColumn) =>
  type === 'money' || type === 'number' || type === 'percent';

function show({ type }: ReportColumn, value: ReportCell | undefined): string {
  if (value === null || value === undefined) return '';
  if (type === 'money') return formatMoney(String(value));
  if (type === 'date') return formatDate(String(value));
  return type === 'percent' ? `${value}%` : String(value);
}

/** Wide reports scroll inside their own box, never the whole page. */
function ReportTable({ report: { title, columns, rows, totals } }: { report: Report }) {
  const align = (column: ReportColumn) => (isNumeric(column) ? 'text-right' : 'text-left');
  return (
    <div
      role="region"
      aria-label={title}
      tabIndex={0}
      className="hidden overflow-x-auto focus-visible:-outline-offset-2 md:block"
    >
      <table className="w-full text-sm whitespace-nowrap tabular-nums">
        <thead className="bg-ink-50 text-xs text-ink-600">
          <tr>
            {columns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className={`px-3 py-3 font-semibold first:pl-6 last:pr-6 ${align(column)}`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map((row, index) => (
            <tr key={index} className="transition-colors hover:bg-peacock-50/60">
              {columns.map((column, position) => (
                <td
                  key={column.label}
                  className={`max-w-64 truncate px-3 py-3.5 first:pl-6 first:font-semibold last:pr-6 ${align(column)}`}
                >
                  {show(column, row[position])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {totals && (
          <tfoot className="border-t-2 border-ink-900 font-bold">
            <tr>
              {columns.map((column, position) => (
                <td
                  key={column.label}
                  className={`px-3 py-3.5 first:pl-6 last:pr-6 ${align(column)}`}
                >
                  {show(column, totals[position])}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function ReportCards({ report: { columns, rows, totals } }: { report: Report }) {
  return (
    <ul className="divide-y divide-ink-100 md:hidden">
      {[...rows, ...(totals ? [totals] : [])].map((row, index) => (
        <li key={index} className={`p-5 ${index === rows.length ? 'bg-peacock-50' : ''}`}>
          <p className="font-bold break-words">{show(columns[0]!, row[0])}</p>
          <dl className="mt-2 space-y-1.5 text-sm">
            {columns.slice(1).map((column, position) => {
              const text = show(column, row[position + 1]);
              return (
                text && (
                  <div key={column.label} className="flex justify-between gap-4">
                    <dt className="shrink-0 text-ink-600">{column.label}</dt>
                    <dd className="min-w-0 text-right font-semibold break-words tabular-nums">
                      {text}
                    </dd>
                  </div>
                )
              );
            })}
          </dl>
        </li>
      ))}
    </ul>
  );
}
