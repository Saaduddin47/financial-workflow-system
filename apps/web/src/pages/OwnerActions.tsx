import type { ExpenseDetail } from '@finance/shared';
import { CircleX, MessageCircleQuestionMark, Send, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useDeleteExpense, useSubmitExpense, useWithdrawExpense } from '../api/expenses';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SubmitButton } from '../components/feedback';
import { TextAreaField } from '../components/Field';
import { errorMessage } from '../lib/form';

const showError = (error: Error) => toast.error(errorMessage(error));

const isBlocked = (expense: ExpenseDetail) =>
  expense.findings.some((finding) => finding.effect === 'BLOCK');

/** What the owner can do next, for the stages where there is something to do. */
export function OwnerActions({ expense }: { expense: ExpenseDetail }) {
  if (expense.status === 'DRAFT') return <DraftActions expense={expense} />;
  if (expense.status === 'SUBMITTED' || expense.status === 'INFO_REQUESTED') {
    return <WithdrawButton expense={expense} />;
  }
  return null;
}

/** Puts a reviewer's question or refusal at the top, where the owner cannot miss it. */
export function ReviewerMessage({ expense }: { expense: ExpenseDetail }) {
  const { status, approvalSteps } = expense;
  if (status !== 'INFO_REQUESTED' && status !== 'REJECTED') return null;
  const step = approvalSteps.findLast((step) => step.status === status);
  if (!step) return null;
  const rejected = status === 'REJECTED';
  const Icon = rejected ? CircleX : MessageCircleQuestionMark;
  return (
    <section
      className={`rounded-2xl border p-5 sm:p-6 ${rejected ? 'border-coral-500/40 bg-coral-50' : 'border-marigold-400/60 bg-marigold-50'}`}
    >
      <div className="flex items-start gap-3">
        <Icon
          aria-hidden
          size={22}
          className={`shrink-0 ${rejected ? 'text-coral-700' : 'text-marigold-700'}`}
        />
        <div className="min-w-0">
          <h2 className="font-bold">
            {step.decidedBy} {rejected ? 'rejected this expense' : 'has a question'}
          </h2>
          <p className="mt-1 break-words whitespace-pre-line">{step.comment}</p>
        </div>
      </div>
      {!rejected && <Reply expense={expense} />}
    </section>
  );
}

function Reply({ expense }: { expense: ExpenseDetail }) {
  const submit = useSubmitExpense(expense.id);
  const [note, setNote] = useState('');
  return (
    <form
      className="mt-5"
      onSubmit={(event) => {
        event.preventDefault();
        submit.mutate(note.trim() || null, {
          onSuccess: () => toast.success(`${expense.number} is back with your reviewers`),
          onError: showError,
        });
      }}
    >
      <TextAreaField
        label="Your reply"
        hint="You can also edit the details or add documents below before sending it back."
        maxLength={500}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <SubmitButton
        className="btn-primary mt-4 w-full sm:w-auto"
        pending={submit.isPending}
        disabled={submit.isPending || isBlocked(expense)}
      >
        <Send aria-hidden size={16} />
        Send back for review
      </SubmitButton>
    </form>
  );
}

function WithdrawButton({ expense }: { expense: ExpenseDetail }) {
  const withdraw = useWithdrawExpense(expense.id);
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
      {expense.status === 'SUBMITTED' ? 'Withdraw to make changes' : 'Withdraw from review'}
    </SubmitButton>
  );
}

function DraftActions({ expense }: { expense: ExpenseDetail }) {
  const navigate = useNavigate();
  const submit = useSubmitExpense(expense.id);
  const remove = useDeleteExpense(expense.id);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="space-y-3">
      <SubmitButton
        type="button"
        className="btn-primary w-full"
        pending={submit.isPending}
        disabled={isBlocked(expense) || submit.isPending}
        onClick={() =>
          submit.mutate(null, {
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
