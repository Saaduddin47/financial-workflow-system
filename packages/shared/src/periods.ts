import type { PolicyPeriod } from './expenses.js';

const PERIOD_MONTHS: Record<PolicyPeriod, number> = { MONTH: 1, QUARTER: 3, YEAR: 12 };

const monthName = new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' });

const toDate = (date: string) => new Date(`${date}T00:00:00Z`);
const toText = (date: Date) => date.toISOString().slice(0, 10);

/**
 * The calendar month, quarter or year containing a date. The end is exclusive. Dates are midnight
 * UTC, the way the database driver returns date columns.
 */
export function periodRange(date: Date, period: PolicyPeriod): { start: Date; end: Date } {
  const months = PERIOD_MONTHS[period];
  const first = Math.floor(date.getUTCMonth() / months) * months;
  const year = date.getUTCFullYear();
  return {
    start: new Date(Date.UTC(year, first, 1)),
    end: new Date(Date.UTC(year, first + months, 1)),
  };
}

/** The first day of the period containing a date, both written as 2026-12-27. */
export function periodStart(date: string, period: PolicyPeriod): string {
  return toText(periodRange(toDate(date), period).start);
}

/** The first day of the period that comes a number of periods later, or earlier if negative. */
export function shiftPeriod(date: string, period: PolicyPeriod, by: number): string {
  const { start } = periodRange(toDate(date), period);
  start.setUTCMonth(start.getUTCMonth() + by * PERIOD_MONTHS[period]);
  return toText(start);
}

/** "December 2026", "October to December 2026" or "2026". */
export function formatPeriod(date: string, period: PolicyPeriod): string {
  const { start, end } = periodRange(toDate(date), period);
  const year = start.getUTCFullYear();
  if (period === 'YEAR') return String(year);
  const first = monthName.format(start);
  if (period === 'MONTH') return `${first} ${year}`;
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 1, 1));
  return `${first} to ${monthName.format(last)} ${year}`;
}
