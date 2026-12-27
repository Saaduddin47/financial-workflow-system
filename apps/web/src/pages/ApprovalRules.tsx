import {
  type ApprovalLevel,
  type ApprovalRule,
  approvalRuleInputSchema,
  formatMoney,
} from '@finance/shared';
import { Crown, Landmark, type LucideIcon, Pencil, UserRoundCheck } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { useApprovalRules, useSaveApprovalRule } from '../api/approvals';
import { ErrorState, FormError, StatusBadge } from '../components/feedback';
import { ActiveField, FormButtons, TextField } from '../components/Field';
import { SidePanel } from '../components/SidePanel';
import { type FieldErrors, readForm, validate } from '../lib/form';
import { APPROVAL_LEVEL_LABELS } from '../lib/labels';

const LOOKS: Record<ApprovalLevel, { icon: LucideIcon; tone: string }> = {
  MANAGER: { icon: UserRoundCheck, tone: 'from-peacock-400 to-peacock-200' },
  SENIOR_MANAGER: { icon: Crown, tone: 'from-marigold-400 to-[#ffd98a]' },
  FINANCE: { icon: Landmark, tone: 'from-plum-500 to-[#e5a5e2]' },
};

function formatHours(hours: number): string {
  if (hours % 24 !== 0) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return `${hours / 24} ${hours === 24 ? 'day' : 'days'}`;
}

export function ApprovalRules({ canEdit }: { canEdit: boolean }) {
  const rules = useApprovalRules();
  const [open, setOpen] = useState(false);
  // Kept while the panel slides away, so its content does not change on the way out.
  const [editing, setEditing] = useState<ApprovalRule>();

  return (
    <section className="card">
      <h2 className="font-bold">Approval steps</h2>
      <p className="mt-1 text-sm text-ink-600">
        Each expense passes through these in order. A missed deadline goes to someone more senior.
      </p>
      {rules.isError ? (
        <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />
      ) : !rules.data ? (
        <div className="skeleton mt-5 h-36" />
      ) : (
        <ol className="mt-5 grid gap-4 lg:grid-cols-3">
          {rules.data.map((rule, index) => {
            const { icon: Icon, tone } = LOOKS[rule.level];
            const label = APPROVAL_LEVEL_LABELS[rule.level];
            return (
              <li
                key={rule.level}
                className={`relative rounded-2xl border border-ink-100 p-4 ${rule.isActive ? 'bg-linear-to-br from-white to-peacock-50/60' : 'bg-ink-50'}`}
              >
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className={`flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-ink-950 ${tone}`}
                  >
                    <Icon size={20} />
                  </span>
                  <h3 className="min-w-0 flex-1 font-bold">
                    <span className="block text-xs font-semibold text-ink-600">
                      Step {index + 1}
                    </span>
                    {label}
                  </h3>
                  {canEdit && (
                    <button
                      type="button"
                      aria-label={`Edit ${label} approval`}
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-600 transition hover:bg-peacock-50 hover:text-peacock-700"
                      onClick={() => {
                        setEditing(rule);
                        setOpen(true);
                      }}
                    >
                      <Pencil aria-hidden size={17} />
                    </button>
                  )}
                </div>
                <p className="mt-4 text-sm font-semibold">
                  {Number(rule.minAmount) > 0
                    ? `Expenses of ${formatMoney(rule.minAmount)} or more`
                    : 'Every expense'}
                </p>
                <div className="mt-1 flex items-center justify-between gap-3 text-sm text-ink-600">
                  Decide within {formatHours(rule.dueHours)}
                  <StatusBadge active={rule.isActive} />
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <SidePanel
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `${APPROVAL_LEVEL_LABELS[editing.level]} approval` : ''}
        description="Applies to new submissions. Expenses already in review keep their steps."
      >
        {editing && <ApprovalRuleForm rule={editing} onDone={() => setOpen(false)} />}
      </SidePanel>
    </section>
  );
}

function ApprovalRuleForm({ rule, onDone }: { rule: ApprovalRule; onDone: () => void }) {
  const save = useSaveApprovalRule(rule.level);
  const [errors, setErrors] = useState<FieldErrors>({});
  const isFinance = rule.level === 'FINANCE';

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readForm(event.currentTarget);
    const { data, errors } = validate(approvalRuleInputSchema, {
      ...values,
      // Finance reviews every expense, so only its deadline can change.
      ...(isFinance ? { minAmount: '0', isActive: true } : { isActive: values.isActive === 'on' }),
    });
    setErrors(errors ?? {});
    if (!data) return;
    save.mutate(data, {
      onSuccess: () => {
        toast.success('The approval step was saved');
        onDone();
      },
    });
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      {!isFinance && (
        <TextField
          label="From amount (₹)"
          name="minAmount"
          inputMode="decimal"
          hint="Use 0 to include every expense."
          defaultValue={rule.minAmount}
          error={errors.minAmount}
        />
      )}
      <TextField
        label="Hours to decide"
        name="dueHours"
        inputMode="numeric"
        defaultValue={rule.dueHours}
        error={errors.dueHours}
      />
      {!isFinance && <ActiveField label="Use this step" defaultChecked={rule.isActive} />}
      <FormError error={save.error} />
      <FormButtons pending={save.isPending} onCancel={onDone} />
    </form>
  );
}
