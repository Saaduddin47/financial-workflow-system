import {
  type BudgetQuery,
  budgetQuerySchema,
  companyToday,
  periodStart,
  type PolicyPeriod,
  shiftPeriod,
} from '@finance/shared';
import { useSearchParams } from 'react-router-dom';

/** The period lives in the address bar, so a view can be shared, reloaded or opened from an email. */
export function usePeriod() {
  const [params, setParams] = useSearchParams();
  const { data } = budgetQuerySchema.safeParse(Object.fromEntries(params));
  const query: BudgetQuery = data ?? { period: 'MONTH', date: companyToday() };

  const show = (next: BudgetQuery) => setParams({ ...next }, { replace: true });
  return {
    query,
    isCurrent: periodStart(query.date, query.period) === periodStart(companyToday(), query.period),
    setPeriod: (period: PolicyPeriod) => show({ ...query, period }),
    step: (by: number) => show({ ...query, date: shiftPeriod(query.date, query.period, by) }),
    showToday: () => show({ ...query, date: companyToday() }),
  };
}
