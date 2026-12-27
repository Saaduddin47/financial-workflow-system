import {
  formatMoney,
  type InvoiceDetail,
  type InvoiceMatch,
  type InvoiceReviewInput,
  invoiceReviewSchema,
} from '@finance/shared';
import { Check, Link2, UserRoundCheck, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useReviewInvoice } from '../api/finance';
import { BudgetEffect } from '../components/budget-ui';
import { ExpenseStatusBadge } from '../components/expense-ui';
import { SubmitButton } from '../components/feedback';
import { TextAreaField } from '../components/Field';
import { errorMessage, validate } from '../lib/form';
import { formatDate } from '../lib/format';

const DONE: Record<InvoiceReviewInput['decision'], string> = {
  VERIFY: 'was verified and is ready to be paid',
  MATCH: 'was settled with the expense',
  REJECT: 'was rejected',
};

function useReview(invoice: InvoiceDetail) {
  const review = useReviewInvoice(invoice.id);
  return {
    running: review.isPending ? review.variables.decision : null,
    send: (input: InvoiceReviewInput) =>
      review.mutate(input, {
        onSuccess: () => toast.success(`${invoice.number} ${DONE[input.decision]}`),
        onError: (error) => toast.error(errorMessage(error)),
      }),
  };
}

export function InvoiceReview({ invoice }: { invoice: InvoiceDetail }) {
  const { running, send } = useReview(invoice);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string>();

  if (!invoice.canReview) {
    return (
      <section className="card flex items-start gap-3 text-sm">
        <UserRoundCheck aria-hidden size={20} className="shrink-0 text-peacock-700" />
        <div>
          <h2 className="font-bold">Waiting for a colleague</h2>
          <p className="mt-1 text-ink-600">
            You entered or last changed this invoice, so someone else in finance has to review it.
          </p>
        </div>
      </section>
    );
  }

  function reject() {
    const { data, errors } = validate(invoiceReviewSchema, { decision: 'REJECT', comment });
    setError(errors?.comment);
    if (data) send(data);
  }

  return (
    <section className="card relative overflow-hidden border-peacock-400! shadow-lift!">
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-1.5 bg-linear-to-r from-peacock-400 via-marigold-400 to-coral-500"
      />
      <h2 className="font-bold">Your review</h2>
      <p className="mt-1 mb-4 text-sm text-ink-600">
        {invoice.document
          ? 'Compare the details with the document. A different person then authorizes the payment.'
          : 'Attach the document before verifying this invoice.'}
      </p>
      <BudgetEffect impacts={invoice.budgetImpact} />
      <TextAreaField
        label="Reason"
        hint="Needed only when you reject."
        maxLength={500}
        value={comment}
        error={error}
        onChange={(event) => setComment(event.target.value)}
      />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <SubmitButton
          type="button"
          pending={running === 'VERIFY'}
          disabled={running !== null || !invoice.document}
          onClick={() => send({ decision: 'VERIFY' })}
        >
          <Check aria-hidden size={16} />
          Verify
        </SubmitButton>
        <SubmitButton
          type="button"
          className="btn-secondary text-coral-700!"
          pending={running === 'REJECT'}
          disabled={running !== null}
          onClick={reject}
        >
          <X aria-hidden size={16} />
          Reject
        </SubmitButton>
      </div>
    </section>
  );
}

/** Helps the reviewer notice that an employee has already paid this bill. */
export function PossibleMatches({ invoice }: { invoice: InvoiceDetail }) {
  const { running, send } = useReview(invoice);
  if (invoice.possibleMatches.length === 0) return null;
  return (
    <section className="card">
      <h2 className="font-bold">Did an employee already pay this?</h2>
      <p className="mt-1 text-sm text-ink-600">
        If one of these expenses is the same purchase, settle the invoice with it so that it is not
        paid twice.
      </p>
      <ul className="mt-4 space-y-3">
        {invoice.possibleMatches.map((match) => (
          <li key={match.expense.id} className="rounded-xl border border-ink-100 p-4">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 text-sm">
                <Link
                  to={`/expenses/${match.expense.id}`}
                  className="font-semibold break-words text-peacock-700 hover:underline"
                >
                  {match.expense.number} · {match.expense.merchant}
                </Link>
                <p className="text-ink-600">
                  {match.expense.submitter} · {formatDate(match.expense.expenseDate)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <ExpenseStatusBadge status={match.expense.status} />
                <span className="font-bold tabular-nums">{formatMoney(match.expense.amount)}</span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium text-marigold-700">{match.reason}</p>
              {invoice.canReview && match.canMatch ? (
                <SubmitButton
                  type="button"
                  className="btn-secondary"
                  pending={running !== null}
                  onClick={() => send({ decision: 'MATCH', expenseId: match.expense.id })}
                >
                  <Link2 aria-hidden size={16} />
                  Settle with this expense
                </SubmitButton>
              ) : (
                <p className="text-xs text-ink-600">{explain(invoice, match)}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function explain(invoice: InvoiceDetail, { canMatch, expense }: InvoiceMatch): string {
  if (canMatch) {
    return invoice.status === 'RECEIVED'
      ? 'The reviewer can settle the invoice with it'
      : 'Reopen the invoice to settle it this way';
  }
  return expense.status === 'APPROVED'
    ? 'The amounts are different'
    : 'Can be used once the expense is approved';
}
