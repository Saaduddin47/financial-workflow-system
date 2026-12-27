import {
  budgetInputSchema,
  type BudgetQuery,
  type DepartmentBudget,
  formatPeriod,
  periodStart,
  shiftPeriod,
} from '@finance/shared';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { useSetBudget } from '../api/budgets';
import { FormError } from '../components/feedback';
import { FormButtons, TextField } from '../components/Field';
import { SidePanel } from '../components/SidePanel';
import { type FieldErrors, readForm, validate } from '../lib/form';

const NOUNS = { MONTH: 'months', QUARTER: 'quarters', YEAR: 'years' };

export function BudgetPanel({
  open,
  onClose,
  item,
  query,
}: {
  open: boolean;
  onClose: () => void;
  item?: DepartmentBudget;
  query: BudgetQuery;
}) {
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={`${item?.budget ? 'Change' : 'Set'} the budget`}
      description={`${item?.department.name ?? ''} · ${formatPeriod(query.date, query.period)}`}
    >
      {item && <BudgetForm item={item} query={query} onDone={onClose} />}
    </SidePanel>
  );
}

function BudgetForm({
  item: { department, budget },
  query: { period, date },
  onDone,
}: {
  item: DepartmentBudget;
  query: BudgetQuery;
  onDone: () => void;
}) {
  const save = useSetBudget();
  const [errors, setErrors] = useState<FieldErrors>({});
  const year = date.slice(0, 4);
  const hasLater = periodStart(shiftPeriod(date, period, 1), 'YEAR').startsWith(year);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readForm(event.currentTarget);
    const { data, errors } = validate(budgetInputSchema, {
      ...values,
      departmentId: department.id,
      period,
      date,
      repeat: values.repeat === 'on',
    });
    setErrors(errors ?? {});
    if (!data) return;
    save.mutate(data, {
      onSuccess: ({ periods }) => {
        const saved = `Budget for ${department.name} saved`;
        toast.success(periods > 1 ? `${saved} for ${periods} ${NOUNS[period]}` : saved);
        onDone();
      },
    });
  }

  return (
    <form noValidate className="space-y-5" onSubmit={handleSubmit}>
      <FormError error={save.error} />
      <TextField
        label="Budget (₹)"
        name="amount"
        inputMode="decimal"
        autoFocus
        defaultValue={budget?.amount}
        error={errors.amount}
      />
      <TextField
        label="Warn at (%)"
        name="warnAt"
        type="number"
        min={1}
        max={99}
        inputMode="numeric"
        defaultValue={budget?.warnAt ?? 80}
        error={errors.warnAt}
        hint="Finance and the department's managers hear about it at this level, and again when everything is used."
      />
      {hasLater && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-ink-200 p-4 text-sm font-semibold transition hover:border-peacock-400">
          <input type="checkbox" name="repeat" className="size-5 shrink-0 accent-peacock-700" />
          Also use it for later {NOUNS[period]} of {year} without a budget
        </label>
      )}
      <FormButtons pending={save.isPending} onCancel={onDone} />
    </form>
  );
}
