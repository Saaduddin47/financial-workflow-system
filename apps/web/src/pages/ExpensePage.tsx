import { type ExpenseDetail, type ExpenseFinding, formatMoney } from '@finance/shared';
import { ArrowLeft, CircleCheck, CircleX, Flag, Pencil, Send, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  useDeleteExpense,
  useExpense,
  useSubmitExpense,
  useWithdrawExpense,
} from '../api/expenses';
import { useCurrentUser } from '../auth/auth-context';
import { Aurora } from '../components/Aurora';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CategoryIcon, ExpenseStatusBadge } from '../components/expense-ui';
import { ErrorState, SubmitButton } from '../components/feedback';
import { SidePanel } from '../components/SidePanel';
import { errorMessage } from '../lib/form';
import { formatDate, formatDateTime } from '../lib/format';
import { ExpenseDocuments } from './ExpenseDocuments';
import { ExpenseForm } from './ExpenseForm';

export function ExpensePage() {
  const { id = '' } = useParams();
  const expense = useExpense(id);

  return (
    <div className="space-y-6">
      <Link
        to="/expenses"
        className="group inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-600 hover:text-peacock-700"
      >
        <ArrowLeft
          aria-hidden
          size={16}
          className="transition-transform group-hover:-translate-x-1"
        />
        All expenses
      </Link>
      {expense.isError ? (
        <div className="card">
          <ErrorState error={expense.error} onRetry={() => void expense.refetch()} />
        </div>
      ) : !expense.data ? (
        <div role="status" className="space-y-6">
          <span className="sr-only">Loading…</span>
          <div className="skeleton h-48 rounded-3xl" />
          <div className="skeleton h-72 rounded-2xl" />
        </div>
      ) : (
        <ExpenseView key={id} expense={expense.data} />
      )}
    </div>
  );
}

function ExpenseView({ expense }: { expense: ExpenseDetail }) {
  const isOwner = useCurrentUser().id === expense.submitter.id;
  const canEdit = isOwner && expense.status === 'DRAFT';
  const [editing, setEditing] = useState(false);
  const details = [
    ['Date', formatDate(expense.expenseDate)],
    ['Category', expense.category.name],
    ['Invoice or bill number', expense.invoiceNumber ?? 'Not given'],
    ['Submitted by', expense.submitter.fullName],
    ...(expense.submittedAt
      ? [
          ['Submitted', formatDateTime(expense.submittedAt)],
          ['Department', expense.department?.name ?? 'Not set'],
        ]
      : []),
  ];

  return (
    <>
      <section className="surface-ink rounded-3xl p-6 shadow-lift sm:p-8">
        <Aurora />
        <div className="flex flex-wrap items-start gap-4">
          <CategoryIcon name={expense.category.name} large />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-peacock-200">{expense.number}</p>
            <h1 className="text-xl font-bold break-words sm:text-2xl">{expense.merchant}</h1>
          </div>
          <ExpenseStatusBadge status={expense.status} />
        </div>
        <p className="mt-6 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
          {formatMoney(expense.amount)}
        </p>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <section className="card">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-bold">Details</h2>
              {canEdit && (
                <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
                  <Pencil aria-hidden size={16} />
                  Edit
                </button>
              )}
            </div>
            <p className="mt-4 break-words whitespace-pre-line">{expense.description}</p>
            <dl className="mt-5 grid gap-4 border-t border-ink-100 pt-5 text-sm sm:grid-cols-2">
              {details.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-ink-600">{label}</dt>
                  <dd className="mt-0.5 font-semibold break-words">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <ExpenseDocuments expense={expense} canEdit={canEdit} />
        </div>
        <div className="space-y-6 lg:sticky lg:top-6">
          <Checks expense={expense} />
          {isOwner && <OwnerActions expense={expense} />}
        </div>
      </div>

      <SidePanel
        open={editing}
        onClose={() => setEditing(false)}
        title={`Edit ${expense.number}`}
        description="Policy checks run again when you save."
      >
        <ExpenseForm
          expense={expense}
          onSaved={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      </SidePanel>
    </>
  );
}

function Checks({ expense }: { expense: ExpenseDetail }) {
  const isDraft = expense.status === 'DRAFT';
  return (
    <section className="card">
      <h2 className="font-bold">Policy checks</h2>
      {expense.findings.length === 0 ? (
        <p className="mt-4 flex items-start gap-3 rounded-xl bg-peacock-50 p-3 text-sm font-medium text-peacock-800">
          <CircleCheck aria-hidden size={18} className="mt-px shrink-0" />
          {isDraft ? 'No problems found. Ready to submit.' : 'No problems were found.'}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {expense.findings.map((finding) => (
            <Finding key={finding.message} finding={finding} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Finding({ finding }: { finding: ExpenseFinding }) {
  const blocks = finding.effect === 'BLOCK';
  const Icon = blocks ? CircleX : Flag;
  return (
    <li
      className={`flex items-start gap-3 rounded-xl p-3 text-sm ${blocks ? 'bg-coral-50 text-coral-700' : 'bg-marigold-50 text-marigold-700'}`}
    >
      <Icon aria-hidden size={18} className="mt-px shrink-0" />
      <div>
        <p className="font-bold">{blocks ? 'Fix before submitting' : 'Reviewers will see this'}</p>
        <p className="mt-0.5">{finding.message}</p>
        {finding.related && (
          <Link
            to={`/expenses/${finding.related.id}`}
            className="mt-1 inline-block font-semibold underline underline-offset-2"
          >
            Open {finding.related.number}
          </Link>
        )}
      </div>
    </li>
  );
}

function OwnerActions({ expense }: { expense: ExpenseDetail }) {
  const navigate = useNavigate();
  const submit = useSubmitExpense(expense.id);
  const withdraw = useWithdrawExpense(expense.id);
  const remove = useDeleteExpense(expense.id);
  const [confirming, setConfirming] = useState(false);
  const showError = (error: Error) => toast.error(errorMessage(error));

  if (expense.status === 'SUBMITTED') {
    return (
      <SubmitButton
        type="button"
        className="btn-secondary w-full"
        pending={withdraw.isPending}
        onClick={() =>
          withdraw.mutate(undefined, {
            onSuccess: () => toast.success(`${expense.number} is a draft again`),
            onError: showError,
          })
        }
      >
        <Undo2 aria-hidden size={16} />
        Withdraw to make changes
      </SubmitButton>
    );
  }

  const blocked = expense.findings.some((finding) => finding.effect === 'BLOCK');
  return (
    <div className="space-y-3">
      <SubmitButton
        type="button"
        className="btn-primary w-full"
        pending={submit.isPending}
        disabled={blocked || submit.isPending}
        onClick={() =>
          submit.mutate(undefined, {
            onSuccess: () => toast.success(`${expense.number} was submitted`),
            onError: showError,
          })
        }
      >
        <Send aria-hidden size={16} />
        Submit expense
      </SubmitButton>
      <button
        type="button"
        className="btn-secondary w-full text-coral-700!"
        onClick={() => setConfirming(true)}
      >
        <Trash2 aria-hidden size={16} />
        Delete draft
      </button>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Delete ${expense.number}?`}
        text="The draft and its documents will be removed for good."
        confirmLabel="Delete draft"
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              toast.success(`${expense.number} was deleted`);
              void navigate('/expenses', { replace: true });
            },
          })
        }
      />
    </div>
  );
}
