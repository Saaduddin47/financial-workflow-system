import type { ApprovalStep, ApprovalStepStatus, ExpenseDetail } from '@finance/shared';
import {
  Check,
  ChevronDown,
  Clock,
  Hourglass,
  type LucideIcon,
  MessageCircleQuestionMark,
  Minus,
  X,
} from 'lucide-react';
import { formatDateTime, formatDue } from '../lib/format';
import { APPROVAL_LEVEL_LABELS } from '../lib/labels';

const LOOKS: Record<ApprovalStepStatus, { icon: LucideIcon; style: string }> = {
  APPROVED: { icon: Check, style: 'bg-peacock-700 text-white' },
  REJECTED: { icon: X, style: 'bg-coral-700 text-white' },
  INFO_REQUESTED: { icon: MessageCircleQuestionMark, style: 'bg-marigold-400 text-ink-950' },
  PENDING: { icon: Hourglass, style: 'bg-marigold-50 text-marigold-700 ring-2 ring-marigold-400' },
  WAITING: { icon: Clock, style: 'bg-ink-50 text-ink-600 ring-1 ring-ink-200' },
  SKIPPED: { icon: Minus, style: 'bg-ink-50 text-ink-600 ring-1 ring-ink-200' },
  CANCELLED: { icon: Minus, style: 'bg-ink-50 text-ink-600 ring-1 ring-ink-200' },
};

function reviewer({ approver, group, escalated }: ApprovalStep): string {
  if (approver) return approver;
  if (group === 'ADMIN') return 'an administrator';
  return escalated ? 'finance or an administrator' : 'the finance team';
}

function summarize(step: ApprovalStep): string {
  switch (step.status) {
    case 'APPROVED':
      return `Approved by ${step.decidedBy}`;
    case 'REJECTED':
      return `Rejected by ${step.decidedBy}`;
    case 'INFO_REQUESTED':
      return `${step.decidedBy} asked for more information`;
    case 'PENDING':
      return `Waiting for ${reviewer(step)}`;
    case 'WAITING':
      return `Then goes to ${reviewer(step)}`;
    case 'SKIPPED':
      return 'Not needed, already reviewed at this level';
    case 'CANCELLED':
      return 'Review ended before this step';
  }
}

export function ApprovalTimeline({ expense }: { expense: ExpenseDetail }) {
  const { approvalSteps: steps, status } = expense;
  if (steps.length === 0) return null;
  // A withdrawn expense is a draft again, so all of its reviews are in the past.
  const current = status === 'DRAFT' ? null : Math.max(...steps.map((step) => step.round));
  const earlier = steps.filter((step) => step.round !== current);

  return (
    <section className="card">
      <h2 className="font-bold">Approval</h2>
      {current !== null && <Steps steps={steps.filter((step) => step.round === current)} />}
      {earlier.length > 0 && (
        <details className="group mt-4 border-t border-ink-100 pt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold text-ink-600 hover:text-peacock-700">
            Earlier reviews
            <ChevronDown
              aria-hidden
              size={16}
              className="transition-transform group-open:rotate-180"
            />
          </summary>
          {[...new Set(earlier.map((step) => step.round))].map((round) => (
            <div key={round} className="mt-2">
              <h3 className="text-sm font-semibold">Review {round}</h3>
              <Steps steps={earlier.filter((step) => step.round === round)} />
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

function Steps({ steps }: { steps: ApprovalStep[] }) {
  return (
    <ol className="mt-4">
      {steps.map((step) => (
        <Step key={step.id} step={step} />
      ))}
    </ol>
  );
}

function Step({ step }: { step: ApprovalStep }) {
  const { icon: Icon, style } = LOOKS[step.status];
  const due = step.status === 'PENDING' && step.dueAt ? formatDue(step.dueAt) : null;
  return (
    <li className="group/step relative flex gap-3 pb-6 last:pb-0">
      <span
        aria-hidden
        className="absolute top-9 bottom-0 left-4 w-0.5 -translate-x-1/2 bg-ink-100 group-last/step:hidden"
      />
      <span
        aria-hidden
        className={`flex size-8 shrink-0 items-center justify-center rounded-full ${style}`}
      >
        <Icon size={16} />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold">{APPROVAL_LEVEL_LABELS[step.level]}</p>
        <p className="text-ink-600">{summarize(step)}</p>
        {step.decidedAt && <p className="text-xs text-ink-600">{formatDateTime(step.decidedAt)}</p>}
        {due && (
          <p
            className={`text-xs font-semibold ${due.overdue ? 'text-coral-700' : 'text-marigold-700'}`}
          >
            {due.text}
            {step.escalated && ' · Passed on after a missed deadline'}
          </p>
        )}
        {step.comment && (
          <blockquote className="mt-2 rounded-xl rounded-tl-none bg-ink-50 p-3 break-words whitespace-pre-line">
            {step.comment}
          </blockquote>
        )}
      </div>
    </li>
  );
}
