import {
  categoryInputSchema,
  type ExpenseCategory,
  formatMoney,
  POLICY_PERIODS,
  POLICY_RULE_TYPES,
  type PolicyPeriod,
  type PolicyRule,
  policyRuleInputSchema,
  type PolicyRuleType,
  ROLES,
} from '@finance/shared';
import {
  CalendarClock,
  CalendarRange,
  CircleX,
  Flag,
  Gauge,
  type LucideIcon,
  Pencil,
  Plus,
  ReceiptIndianRupee,
  ShieldCheck,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { useCategories, usePolicies, useSaveCategory, useSavePolicy } from '../api/expenses';
import { useCurrentUser } from '../auth/auth-context';
import {
  EmptyState,
  ErrorState,
  FormError,
  PageHeader,
  StatusBadge,
  SubmitButton,
} from '../components/feedback';
import { SelectField, TextField } from '../components/Field';
import { ListSkeleton } from '../components/list-controls';
import { SidePanel } from '../components/SidePanel';
import { type FieldErrors, readForm, validate } from '../lib/form';
import { ROLE_LABELS } from '../lib/labels';

const TYPES: Record<PolicyRuleType, { label: string; icon: LucideIcon; tone: string }> = {
  MAX_AMOUNT: {
    label: 'Limit per expense',
    icon: Gauge,
    tone: 'from-peacock-400 to-peacock-200',
  },
  PERIOD_LIMIT: {
    label: 'Total over a period',
    icon: CalendarRange,
    tone: 'from-plum-500 to-[#e5a5e2]',
  },
  RECEIPT_REQUIRED: {
    label: 'Receipt required',
    icon: ReceiptIndianRupee,
    tone: 'from-marigold-400 to-[#ffd98a]',
  },
  MAX_AGE_DAYS: {
    label: 'Submission deadline',
    icon: CalendarClock,
    tone: 'from-coral-500 to-[#ffb59f]',
  },
};

const PERIOD_LABELS: Record<PolicyPeriod, string> = {
  MONTH: 'month',
  QUARTER: 'quarter',
  YEAR: 'year',
};

function describe(rule: PolicyRule): string {
  switch (rule.type) {
    case 'MAX_AMOUNT':
      return `Up to ${formatMoney(rule.amount ?? '0')} per expense`;
    case 'PERIOD_LIMIT':
      return `Up to ${formatMoney(rule.amount ?? '0')} per person each ${PERIOD_LABELS[rule.period ?? 'MONTH']}`;
    case 'RECEIPT_REQUIRED':
      return rule.amount
        ? `Receipt needed from ${formatMoney(rule.amount)}`
        : 'Receipt always needed';
    case 'MAX_AGE_DAYS':
      return `Submit within ${rule.days} days of the expense`;
  }
}

type Panel = { kind: 'rule'; item?: PolicyRule } | { kind: 'category'; item?: ExpenseCategory };

export function PoliciesPage() {
  const isAdmin = useCurrentUser().role === 'ADMIN';
  const rules = usePolicies();
  const [open, setOpen] = useState(false);
  // Kept while the panel slides away, so its content does not change on the way out.
  const [panel, setPanel] = useState<Panel>({ kind: 'rule' });
  const show = (next: Panel) => {
    setPanel(next);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const noun = panel.kind === 'rule' ? 'policy' : 'category';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Policies"
        description="The rules every expense is checked against."
        action={
          isAdmin && (
            <button type="button" className="btn-primary" onClick={() => show({ kind: 'rule' })}>
              <Plus aria-hidden size={18} />
              Add policy
            </button>
          )
        }
      />

      {rules.isError ? (
        <div className="card">
          <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />
        </div>
      ) : !rules.data ? (
        <div className="card">
          <ListSkeleton />
        </div>
      ) : rules.data.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={ShieldCheck}
            title="No policies yet"
            text="Expenses are only checked for duplicates until a policy is added."
          />
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rules.data.map((rule) => (
            <RuleCard
              key={rule.id}
              rule={rule}
              onEdit={isAdmin ? () => show({ kind: 'rule', item: rule }) : undefined}
            />
          ))}
        </ul>
      )}

      <Categories onEdit={isAdmin ? (item) => show({ kind: 'category', item }) : undefined} />

      <SidePanel
        open={open}
        onClose={close}
        title={panel.item ? `Edit ${panel.item.name}` : `Add a ${noun}`}
        description={
          panel.kind === 'rule'
            ? 'Applies to drafts straight away. Submitted expenses keep their results.'
            : 'Closed categories stay on past expenses.'
        }
      >
        {panel.kind === 'rule' ? (
          <RuleForm rule={panel.item} onDone={close} />
        ) : (
          <CategoryForm category={panel.item} onDone={close} />
        )}
      </SidePanel>
    </div>
  );
}

function RuleCard({ rule, onEdit }: { rule: PolicyRule; onEdit?: () => void }) {
  const { icon: Icon, tone } = TYPES[rule.type];
  const blocks = rule.effect === 'BLOCK';
  return (
    <li
      className={`card flex flex-col transition duration-300 hover:-translate-y-1 hover:shadow-lift ${rule.isActive ? '' : 'bg-ink-50!'}`}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={`flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-ink-950 ${tone}`}
        >
          <Icon size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold break-words">{rule.name}</h2>
          <p className="text-sm text-ink-600">
            {rule.category?.name ?? 'All categories'} ·{' '}
            {rule.role ? ROLE_LABELS[rule.role] : 'Everyone'}
          </p>
        </div>
        {onEdit && (
          <button
            type="button"
            aria-label={`Edit ${rule.name}`}
            className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-600 transition hover:bg-peacock-50 hover:text-peacock-700"
            onClick={onEdit}
          >
            <Pencil aria-hidden size={17} />
          </button>
        )}
      </div>
      <p className="mt-4 mb-5 font-semibold">{describe(rule)}</p>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-ink-100 pt-4">
        <span
          className={`flex items-center gap-1.5 text-xs font-semibold ${blocks ? 'text-coral-700' : 'text-marigold-700'}`}
        >
          {blocks ? <CircleX aria-hidden size={15} /> : <Flag aria-hidden size={15} />}
          {blocks ? 'Blocks submission' : 'Flags for reviewers'}
        </span>
        <StatusBadge active={rule.isActive} />
      </div>
    </li>
  );
}

function Categories({ onEdit }: { onEdit?: (category?: ExpenseCategory) => void }) {
  const categories = useCategories();
  const chip =
    'inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold';
  return (
    <section className="card">
      <h2 className="font-bold">Expense categories</h2>
      {categories.isError ? (
        <ErrorState error={categories.error} onRetry={() => void categories.refetch()} />
      ) : !categories.data ? (
        <div className="skeleton mt-4 h-11" />
      ) : (
        <ul className="mt-4 flex flex-wrap gap-2">
          {categories.data.map((category) => {
            const style = category.isActive
              ? 'border-ink-200'
              : 'border-dashed border-ink-200 text-ink-600';
            const label = `${category.name}${category.isActive ? '' : ' (closed)'}`;
            return (
              <li key={category.id}>
                {onEdit ? (
                  <button
                    type="button"
                    aria-label={`Edit ${label}`}
                    className={`${chip} ${style} transition hover:border-peacock-400 hover:bg-peacock-50`}
                    onClick={() => onEdit(category)}
                  >
                    {label}
                    <Pencil aria-hidden size={14} className="text-ink-500" />
                  </button>
                ) : (
                  <span className={`${chip} ${style}`}>{label}</span>
                )}
              </li>
            );
          })}
          {onEdit && (
            <li>
              <button type="button" className="btn-secondary" onClick={() => onEdit()}>
                <Plus aria-hidden size={16} />
                Add category
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function RuleForm({ rule, onDone }: { rule?: PolicyRule; onDone: () => void }) {
  const save = useSavePolicy(rule?.id);
  const categories = useCategories();
  const [type, setType] = useState<PolicyRuleType>(rule?.type ?? 'MAX_AMOUNT');
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const optional = ['categoryId', 'role', ...(type === 'RECEIPT_REQUIRED' ? ['amount'] : [])];
    const values = readForm(event.currentTarget, optional);
    values.isActive = values.isActive === 'on';
    const { data, errors } = validate(policyRuleInputSchema, values);
    setErrors(errors ?? {});
    if (!data) return;
    save.mutate(data, {
      onSuccess: () => {
        toast.success(`${data.name} was saved`);
        onDone();
      },
    });
  }

  if (!categories.data) return <div className="skeleton h-80" />;
  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <TextField
        label="Name"
        name="name"
        placeholder="Meal limit"
        defaultValue={rule?.name}
        error={errors.name}
      />
      <SelectField
        label="What it checks"
        name="type"
        value={type}
        onChange={(event) => setType(event.target.value as PolicyRuleType)}
      >
        {POLICY_RULE_TYPES.map((value) => (
          <option key={value} value={value}>
            {TYPES[value].label}
          </option>
        ))}
      </SelectField>
      <div className="grid gap-5 sm:grid-cols-2">
        {type === 'MAX_AGE_DAYS' ? (
          <TextField
            label="Days allowed"
            name="days"
            inputMode="numeric"
            defaultValue={rule?.days ?? ''}
            error={errors.days}
          />
        ) : (
          <TextField
            label={type === 'RECEIPT_REQUIRED' ? 'From amount (₹, optional)' : 'Limit (₹)'}
            name="amount"
            inputMode="decimal"
            defaultValue={rule?.amount ?? ''}
            error={errors.amount}
          />
        )}
        {type === 'PERIOD_LIMIT' && (
          <SelectField label="Every" name="period" defaultValue={rule?.period ?? 'MONTH'}>
            {POLICY_PERIODS.map((value) => (
              <option key={value} value={value}>
                {PERIOD_LABELS[value]}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField label="Category" name="categoryId" defaultValue={rule?.category?.id ?? ''}>
          <option value="">All categories</option>
          {categories.data.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Applies to" name="role" defaultValue={rule?.role ?? ''}>
          <option value="">Everyone</option>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </SelectField>
      </div>
      <SelectField label="When it is broken" name="effect" defaultValue={rule?.effect ?? 'FLAG'}>
        <option value="FLAG">Flag it for reviewers</option>
        <option value="BLOCK">Block submission</option>
      </SelectField>
      <ActiveField label="Active policy" defaultChecked={rule?.isActive ?? true} />
      <FormError error={save.error} />
      <FormButtons pending={save.isPending} onCancel={onDone} />
    </form>
  );
}

function CategoryForm({ category, onDone }: { category?: ExpenseCategory; onDone: () => void }) {
  const save = useSaveCategory(category?.id);
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readForm(event.currentTarget);
    values.isActive = values.isActive === 'on';
    const { data, errors } = validate(categoryInputSchema, values);
    setErrors(errors ?? {});
    if (!data) return;
    save.mutate(data, {
      onSuccess: () => {
        toast.success(`${data.name} was saved`);
        onDone();
      },
    });
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <TextField label="Name" name="name" defaultValue={category?.name} error={errors.name} />
      <ActiveField label="Open for new expenses" defaultChecked={category?.isActive ?? true} />
      <FormError error={save.error} />
      <FormButtons pending={save.isPending} onCancel={onDone} />
    </form>
  );
}

function ActiveField({ label, defaultChecked }: { label: string; defaultChecked: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-ink-200 p-4 text-sm font-semibold transition hover:border-peacock-400">
      <input
        type="checkbox"
        name="isActive"
        defaultChecked={defaultChecked}
        className="size-5 accent-peacock-700"
      />
      {label}
    </label>
  );
}

function FormButtons({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
  return (
    <div className="flex gap-3">
      <SubmitButton pending={pending}>Save</SubmitButton>
      <button type="button" className="btn-secondary" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
