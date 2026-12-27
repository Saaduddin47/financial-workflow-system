import { type DecisionInput, decisionSchema, type ExpenseDetail } from '@finance/shared';
import { Check, MessageCircleQuestionMark, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useDecide } from '../api/approvals';
import { BudgetEffect } from '../components/budget-ui';
import { SubmitButton } from '../components/feedback';
import { TextAreaField } from '../components/Field';
import { errorMessage, validate } from '../lib/form';

// Others may still have to review it, so this only describes what the viewer did.
const DONE: Record<DecisionInput['decision'], (number: string) => string> = {
  APPROVE: (number) => `You approved ${number}`,
  REJECT: (number) => `You rejected ${number}`,
  REQUEST_INFO: (number) => `You sent ${number} back with a question`,
};

export function DecisionPanel({
  expense,
  stepId,
  onDecided,
}: {
  expense: ExpenseDetail;
  stepId: string;
  onDecided: () => void;
}) {
  const decide = useDecide(stepId);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string>();
  const running = decide.isPending ? decide.variables.decision : null;

  function choose(decision: DecisionInput['decision']) {
    const { data, errors } = validate(decisionSchema, {
      decision,
      comment: decision === 'APPROVE' ? comment.trim() || null : comment,
    });
    setError(errors?.comment);
    if (!data) return;
    decide.mutate(data, {
      onSuccess: () => {
        toast.success(DONE[decision](expense.number));
        onDecided();
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  }

  return (
    <section className="card relative overflow-hidden border-peacock-400! shadow-lift!">
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-1.5 bg-linear-to-r from-peacock-400 via-marigold-400 to-coral-500"
      />
      <h2 className="font-bold">Your decision</h2>
      <p className="mt-1 mb-4 text-sm text-ink-600">
        {expense.submitter.fullName} will see your comment.
      </p>
      <BudgetEffect impacts={expense.budgetImpact} />
      <TextAreaField
        label="Comment"
        hint="Needed when you reject or ask a question."
        maxLength={500}
        value={comment}
        error={error}
        onChange={(event) => setComment(event.target.value)}
      />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <SubmitButton
          type="button"
          className="btn-primary sm:col-span-2"
          pending={running === 'APPROVE'}
          disabled={running !== null}
          onClick={() => choose('APPROVE')}
        >
          <Check aria-hidden size={16} />
          Approve
        </SubmitButton>
        <SubmitButton
          type="button"
          className="btn-secondary"
          pending={running === 'REQUEST_INFO'}
          disabled={running !== null}
          onClick={() => choose('REQUEST_INFO')}
        >
          <MessageCircleQuestionMark aria-hidden size={16} />
          Ask
        </SubmitButton>
        <SubmitButton
          type="button"
          className="btn-secondary text-coral-700!"
          pending={running === 'REJECT'}
          disabled={running !== null}
          onClick={() => choose('REJECT')}
        >
          <X aria-hidden size={16} />
          Reject
        </SubmitButton>
      </div>
    </section>
  );
}
