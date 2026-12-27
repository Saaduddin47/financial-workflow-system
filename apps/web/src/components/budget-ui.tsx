import {
  type Budget,
  type BudgetImpact,
  type BudgetState,
  formatMoney,
  formatPeriod,
  type PolicyPeriod,
  type Spending,
} from '@finance/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import type { usePeriod } from '../lib/use-period';
import { Tabs } from './list-controls';

const PERIOD_TABS: { value: PolicyPeriod; label: string }[] = [
  { value: 'MONTH', label: 'Month' },
  { value: 'QUARTER', label: 'Quarter' },
  { value: 'YEAR', label: 'Year' },
];

const STATES: Record<BudgetState, { label: string; style: string; color: string }> = {
  OK: {
    label: 'On track',
    style: 'bg-peacock-50 text-peacock-800',
    color: 'var(--color-peacock-400)',
  },
  WARNING: {
    label: 'Nearly used',
    style: 'bg-marigold-50 text-marigold-700',
    color: 'var(--color-marigold-400)',
  },
  FULL: { label: 'Used up', style: 'bg-coral-50 text-coral-700', color: 'var(--color-coral-500)' },
};

const usedOf = ({ paid, approved }: Spending) => Number(paid) + Number(approved);

export const usedText = (spending: Spending) => formatMoney(usedOf(spending).toFixed(2));

/** "₹12,000.00 left" or "₹500.00 over". */
export function leftText(amount: string, spending: Spending): string {
  const left = Number(amount) - usedOf(spending);
  return `${formatMoney(Math.abs(left).toFixed(2))} ${left < 0 ? 'over' : 'left'}`;
}

export function PeriodPicker({ period }: { period: ReturnType<typeof usePeriod> }) {
  const { query, isCurrent, setPeriod, step, showToday } = period;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Tabs
        id="budget-period"
        label="Length of the period"
        tabs={PERIOD_TABS}
        value={query.period}
        onChange={(value) => setPeriod(value as PolicyPeriod)}
      />
      <div className="flex flex-1 items-center justify-between gap-2 sm:flex-none">
        {!isCurrent && (
          <button type="button" className="btn-secondary" onClick={showToday}>
            Today
          </button>
        )}
        <button
          type="button"
          aria-label="Earlier"
          className="btn-secondary px-3!"
          onClick={() => step(-1)}
        >
          <ChevronLeft aria-hidden size={18} />
        </button>
        <p aria-live="polite" className="flex-1 text-center text-sm font-bold sm:min-w-52">
          {formatPeriod(query.date, query.period)}
        </p>
        <button
          type="button"
          aria-label="Later"
          className="btn-secondary px-3!"
          onClick={() => step(1)}
        >
          <ChevronRight aria-hidden size={18} />
        </button>
      </div>
    </div>
  );
}

export function BudgetStateBadge({ state }: { state: BudgetState }) {
  const { label, style } = STATES[state];
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${style}`}>{label}</span>
  );
}

/** Half a circle that fills up, for dark surfaces. */
export function BudgetGauge({ percent, state }: { percent: number; state: BudgetState }) {
  const arc = 'M 10 52 A 42 42 0 0 1 94 52';
  return (
    <div className="relative mx-auto w-60 max-w-full shrink-0">
      <svg aria-hidden viewBox="0 0 104 60" className="w-full">
        <path d={arc} fill="none" strokeWidth="11" strokeLinecap="round" stroke="#ffffff24" />
        {percent > 0 && (
          <motion.path
            d={arc}
            fill="none"
            strokeWidth="11"
            strokeLinecap="round"
            stroke={STATES[state].color}
            pathLength={1}
            // The gap is longer than the arc, so the next dash never shows as a dot at the end.
            initial={{ strokeDasharray: '0 2' }}
            animate={{ strokeDasharray: `${Math.min(1, percent / 100)} 2` }}
            transition={{ duration: 1, ease: 'easeOut' }}
          />
        )}
      </svg>
      <p className="absolute inset-x-0 bottom-1 text-center">
        <span className="block text-4xl font-bold tracking-tight tabular-nums">{percent}%</span>
        <span className="text-xs text-white/80">of the budget used</span>
      </p>
    </div>
  );
}

const PARTS = [
  { key: 'paid', label: 'Paid', style: 'bg-peacock-700' },
  { key: 'approved', label: 'Approved, not paid', style: 'bg-peacock-400' },
  { key: 'inReview', label: 'In review', style: 'bg-plum-500/45' },
] as const;

/**
 * Paid, approved and in-review money side by side. The bar grows past the budget when more was
 * spent, and the lines mark the warning level and the limit.
 */
export function SpendingBar({ spending, budget }: { spending: Spending; budget: Budget | null }) {
  const spent = usedOf(spending) + Number(spending.inReview);
  const limit = Number(budget?.amount ?? 0);
  const scale = Math.max(spent, limit) || 1;
  const at = (value: number) => `${(value / scale) * 100}%`;
  return (
    <div>
      <div aria-hidden className="relative">
        <div className="flex h-3.5 overflow-hidden rounded-full bg-ink-100">
          {PARTS.map(({ key, style }, index) => (
            <motion.span
              key={key}
              className={style}
              initial={{ width: 0 }}
              animate={{ width: at(Number(spending[key])) }}
              transition={{ duration: 0.7, delay: index * 0.12, ease: 'easeOut' }}
            />
          ))}
        </div>
        {budget && (
          <>
            <Marker left={at((limit * budget.warnAt) / 100)} style="bg-marigold-400" />
            {spent > limit && <Marker left={at(limit)} style="bg-coral-500" />}
          </>
        )}
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs">
        {PARTS.map(({ key, label, style }) => (
          <div key={key} className="flex items-center gap-2">
            <span aria-hidden className={`size-2.5 rounded-full ${style}`} />
            <dt className="text-ink-600">{label}</dt>
            <dd className="font-bold tabular-nums">{formatMoney(spending[key])}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Marker({ left, style }: { left: string; style: string }) {
  return (
    <span
      className={`absolute -top-1 -bottom-1 w-1 -translate-x-1/2 rounded-full ring-2 ring-white ${style}`}
      style={{ left }}
    />
  );
}

const EFFECTS: Record<BudgetState, string | null> = {
  OK: null,
  WARNING: 'Reaches the warning level',
  FULL: 'Uses up the budget',
};

/** Shown to reviewers before they decide. It informs them and never blocks the decision. */
export function BudgetEffect({ impacts }: { impacts: BudgetImpact[] }) {
  if (impacts.length === 0) return null;
  return (
    <div className="mb-4 rounded-xl bg-ink-50 p-4">
      <h3 className="text-sm font-bold">If you approve, the budget use becomes</h3>
      <ul className="mt-3 space-y-3">
        {impacts.map((impact) => {
          const effect =
            impact.percentAfter > 100 ? 'Goes over the budget' : EFFECTS[impact.stateAfter];
          return (
            <li key={impact.period} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-ink-600">{formatPeriod(impact.start, impact.period)}</span>
                <span className="shrink-0 font-bold tabular-nums">
                  {impact.percentBefore}% <span aria-hidden>→</span>
                  <span className="sr-only">to</span> {impact.percentAfter}%
                </span>
              </div>
              <div
                aria-hidden
                className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-ink-200"
              >
                <motion.span
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{ backgroundColor: STATES[impact.stateAfter].color }}
                  initial={{ width: `${Math.min(100, impact.percentBefore)}%` }}
                  animate={{ width: `${Math.min(100, impact.percentAfter)}%` }}
                  transition={{ duration: 0.8, delay: 0.3, ease: 'easeOut' }}
                />
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-peacock-700"
                  style={{ width: `${Math.min(100, impact.percentBefore)}%` }}
                />
              </div>
              {effect && (
                <p
                  className={`mt-1 text-xs font-semibold ${impact.stateAfter === 'FULL' ? 'text-coral-700' : 'text-marigold-700'}`}
                >
                  {effect}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
