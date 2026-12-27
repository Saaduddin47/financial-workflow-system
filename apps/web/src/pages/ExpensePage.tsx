import {
  EDITABLE_STATUSES,
  type ExpenseDetail,
  type ExpenseFinding,
  formatMoney,
} from '@finance/shared';
import { ArrowRight, CircleCheck, CircleX, Flag, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useExpense } from '../api/expenses';
import { useCurrentUser } from '../auth/auth-context';
import { ApprovalTimeline } from '../components/ApprovalTimeline';
import { Aurora } from '../components/Aurora';
import { BackLink, DetailList, DetailSkeleton, HistoryLink } from '../components/detail-page';
import { CategoryIcon, ExpenseStatusBadge } from '../components/expense-ui';
import { ErrorState } from '../components/feedback';
import { PaymentCard } from '../components/finance-ui';
import { SidePanel } from '../components/SidePanel';
import { formatDate, formatDateTime } from '../lib/format';
import { FINANCE_ROLES } from '../layout/nav-items';
import { DecisionPanel } from './DecisionPanel';
import { ExpenseDocuments } from './ExpenseDocuments';
import { ExpenseForm } from './ExpenseForm';
import { OwnerActions, ReviewerMessage } from './OwnerActions';

export function ExpensePage() {
  const { id = '' } = useParams();
  const expense = useExpense(id);
  const navigate = useNavigate();
  const state = useLocation().state as { from?: string } | null;
  const fromApprovals = state?.from === 'approvals';

  return (
    <div className="space-y-6">
      <BackLink
        to={fromApprovals ? '/approvals' : '/expenses'}
        label={fromApprovals ? 'All approvals' : 'All expenses'}
      />
      {expense.isError ? (
        <div className="card">
          <ErrorState error={expense.error} onRetry={() => void expense.refetch()} />
        </div>
      ) : !expense.data ? (
        <DetailSkeleton />
      ) : (
        <ExpenseView
          key={id}
          expense={expense.data}
          // Reviewers working through their list go straight back to it.
          onDecided={() => fromApprovals && void navigate('/approvals')}
        />
      )}
    </div>
  );
}

function ExpenseView({ expense, onDecided }: { expense: ExpenseDetail; onDecided: () => void }) {
  const viewer = useCurrentUser();
  const isOwner = viewer.id === expense.submitter.id;
  const canEdit = isOwner && EDITABLE_STATUSES.includes(expense.status);
  const [editing, setEditing] = useState(false);
  const details: [string, string][] = [
    ['Date', formatDate(expense.expenseDate)],
    ['Category', expense.category.name],
    ['Invoice or bill number', expense.invoiceNumber ?? 'Not given'],
    ['Submitted by', expense.submitter.fullName],
  ];
  if (expense.submittedAt) {
    details.push(
      ['Submitted', formatDateTime(expense.submittedAt)],
      ['Department', expense.department?.name ?? 'Not set'],
    );
  }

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
          <ExpenseStatusBadge status={expense.status} paymentStatus={expense.payment?.status} />
        </div>
        <p className="mt-6 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
          {formatMoney(expense.amount)}
        </p>
      </section>

      {isOwner && <ReviewerMessage expense={expense} />}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <section className="card">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-bold">Details</h2>
              <div className="flex flex-wrap justify-end gap-2">
                {FINANCE_ROLES.includes(viewer.role) && <HistoryLink entityId={expense.id} />}
                {canEdit && (
                  <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
                    <Pencil aria-hidden size={16} />
                    Edit
                  </button>
                )}
              </div>
            </div>
            <p className="mt-4 break-words whitespace-pre-line">{expense.description}</p>
            {expense.submissionNote && (
              <p className="mt-4 rounded-xl bg-peacock-50 p-3 text-sm break-words whitespace-pre-line">
                <span className="block font-bold">Reply to reviewers</span>
                {expense.submissionNote}
              </p>
            )}
            <DetailList items={details} />
          </section>
          <ExpenseDocuments expense={expense} canEdit={canEdit} />
        </div>
        <div className="space-y-6 lg:sticky lg:top-6">
          {expense.payment && (
            <PaymentCard
              title={isOwner ? 'Your reimbursement' : 'Reimbursement'}
              payment={expense.payment}
            >
              {FINANCE_ROLES.includes(viewer.role) && (
                <NextLink
                  to={`/payments?status=${expense.payment.status}&search=${expense.payment.number}`}
                  label="Go to the payment"
                />
              )}
              {expense.matchedInvoice && (
                <NextLink
                  to={`/invoices/${expense.matchedInvoice.id}`}
                  label={`Also settles ${expense.matchedInvoice.number}`}
                />
              )}
            </PaymentCard>
          )}
          <Checks expense={expense} canEdit={canEdit} />
          {expense.decisionStepId && (
            <DecisionPanel
              expense={expense}
              stepId={expense.decisionStepId}
              onDecided={onDecided}
            />
          )}
          <ApprovalTimeline expense={expense} />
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

function NextLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="group mt-2 flex min-h-11 items-center justify-between gap-3 text-sm font-semibold text-peacock-700"
    >
      {label}
      <ArrowRight
        aria-hidden
        size={16}
        className="transition-transform group-hover:translate-x-1"
      />
    </Link>
  );
}

function Checks({ expense, canEdit }: { expense: ExpenseDetail; canEdit: boolean }) {
  return (
    <section className="card">
      <h2 className="font-bold">Policy checks</h2>
      {expense.findings.length === 0 ? (
        <p className="mt-4 flex items-start gap-3 rounded-xl bg-peacock-50 p-3 text-sm font-medium text-peacock-800">
          <CircleCheck aria-hidden size={18} className="mt-px shrink-0" />
          {canEdit ? 'No problems found. Ready to submit.' : 'No problems were found.'}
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
