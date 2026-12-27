import { formatMoney, type InvoiceDetail } from '@finance/shared';
import { ArrowRight, CircleX, FileText, Pencil, TriangleAlert, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useInvoice, useReopenInvoice, useSetInvoiceDocument } from '../api/finance';
import { Aurora } from '../components/Aurora';
import { BackLink, DetailList, DetailSkeleton, HistoryLink } from '../components/detail-page';
import { DocumentButton, DropZone } from '../components/documents';
import { ErrorState, SubmitButton } from '../components/feedback';
import { InvoiceBadge, PaymentCard } from '../components/finance-ui';
import { IconTile } from '../components/IconTile';
import { SidePanel } from '../components/SidePanel';
import { errorMessage } from '../lib/form';
import { formatDate, formatDateTime } from '../lib/format';
import { InvoiceForm } from './InvoiceForm';
import { InvoiceReview, PossibleMatches } from './InvoiceReview';

export function InvoicePage() {
  const { id = '' } = useParams();
  const invoice = useInvoice(id);
  return (
    <div className="space-y-6">
      <BackLink to="/invoices" label="All invoices" />
      {invoice.isError ? (
        <div className="card">
          <ErrorState error={invoice.error} onRetry={() => void invoice.refetch()} />
        </div>
      ) : !invoice.data ? (
        <DetailSkeleton />
      ) : (
        <InvoiceView key={id} invoice={invoice.data} />
      )}
    </div>
  );
}

function InvoiceView({ invoice }: { invoice: InvoiceDetail }) {
  const [editing, setEditing] = useState(false);
  const canEdit = invoice.status === 'RECEIVED';
  const details: [string, string][] = [
    ['Invoice number', invoice.invoiceNumber],
    ['Department', invoice.department.name],
    ['Invoice date', formatDate(invoice.invoiceDate)],
    ['Due date', formatDate(invoice.dueDate)],
    ['Entered or last changed by', invoice.enteredBy],
    ...(invoice.reviewedBy && invoice.reviewedAt
      ? ([['Reviewed by', `${invoice.reviewedBy}, ${formatDateTime(invoice.reviewedAt)}`]] as [
          string,
          string,
        ][])
      : []),
  ];

  return (
    <>
      <section className="surface-ink rounded-3xl p-6 shadow-lift sm:p-8">
        <Aurora />
        <div className="flex flex-wrap items-start gap-4">
          <IconTile icon={FileText} tone="marigold" large />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-peacock-200">{invoice.number}</p>
            <h1 className="text-xl font-bold break-words sm:text-2xl">{invoice.vendor.name}</h1>
          </div>
          <InvoiceBadge invoice={invoice} />
        </div>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
          <p className="text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
            {formatMoney(invoice.amount)}
          </p>
          {invoice.overdue && (
            <p className="rounded-full bg-coral-500 px-3 py-1.5 text-sm font-bold text-ink-950">
              Overdue since {formatDate(invoice.dueDate)}
            </p>
          )}
        </div>
      </section>

      {invoice.status === 'REJECTED' && (
        <section className="flex items-start gap-3 rounded-2xl border border-coral-500/40 bg-coral-50 p-5 sm:p-6">
          <CircleX aria-hidden size={22} className="shrink-0 text-coral-700" />
          <div className="min-w-0">
            <h2 className="font-bold">{invoice.reviewedBy} rejected this invoice</h2>
            <p className="mt-1 break-words whitespace-pre-line">{invoice.reviewComment}</p>
          </div>
        </section>
      )}
      <Warnings invoice={invoice} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <section className="card">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-bold">Details</h2>
              <div className="flex flex-wrap justify-end gap-2">
                <HistoryLink entityId={invoice.id} />
                {canEdit && (
                  <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
                    <Pencil aria-hidden size={16} />
                    Edit
                  </button>
                )}
              </div>
            </div>
            <p className="mt-4 break-words whitespace-pre-line">{invoice.description}</p>
            <DetailList items={details} />
          </section>
          <InvoiceDocument invoice={invoice} canEdit={canEdit} />
          <PossibleMatches invoice={invoice} />
        </div>
        <div className="min-w-0 space-y-6 lg:sticky lg:top-6">
          {canEdit && <InvoiceReview invoice={invoice} />}
          <Settlement invoice={invoice} />
          <ReopenButton invoice={invoice} />
        </div>
      </div>

      <SidePanel
        open={editing}
        onClose={() => setEditing(false)}
        title={`Edit ${invoice.number}`}
        description="After you save a change, someone else has to review the invoice."
      >
        <InvoiceForm
          invoice={invoice}
          onSaved={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      </SidePanel>
    </>
  );
}

function Warnings({ invoice }: { invoice: InvoiceDetail }) {
  if (invoice.warnings.length === 0) return null;
  return (
    <ul className="space-y-3">
      {invoice.warnings.map(({ message, related }) => (
        <li
          key={message}
          className="flex items-start gap-3 rounded-2xl border border-marigold-400/60 bg-marigold-50 p-4 text-sm text-marigold-700"
        >
          <TriangleAlert aria-hidden size={20} className="mt-px shrink-0" />
          <p>
            <span className="block font-bold">Possible duplicate</span>
            {message}.{' '}
            <Link
              to={`/invoices/${related.id}`}
              className="font-semibold underline underline-offset-2"
            >
              Open {related.number}
            </Link>
          </p>
        </li>
      ))}
    </ul>
  );
}

function InvoiceDocument({ invoice, canEdit }: { invoice: InvoiceDetail; canEdit: boolean }) {
  const setDocument = useSetInvoiceDocument(invoice.id);
  return (
    <section className="card">
      <h2 className="font-bold">Document from the vendor</h2>
      {invoice.document ? (
        <div className="mt-4 flex rounded-xl border border-ink-100 transition-colors hover:border-peacock-400 hover:bg-peacock-50">
          <DocumentButton
            file={invoice.document}
            linkPath={`/invoices/${invoice.id}/document/link`}
          />
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-600">
          {canEdit ? 'Needed before the invoice can be verified.' : 'Nothing was attached.'}
        </p>
      )}
      {canEdit && (
        <DropZone
          label={
            invoice.document
              ? 'Drop a file here to replace it, or choose one'
              : 'Drop the invoice here, or choose a file'
          }
          pending={setDocument.isPending}
          onFile={setDocument.mutateAsync}
        />
      )}
      {invoice.canReview && (
        <p className="mt-3 text-xs text-ink-600">
          If you replace the document, someone else has to review the invoice.
        </p>
      )}
    </section>
  );
}

/** How the invoice gets paid: by the company, or through an employee's expense. */
function Settlement({ invoice }: { invoice: InvoiceDetail }) {
  const { matchedExpense, payment } = invoice;
  const link =
    'group mt-4 flex min-h-11 items-center justify-between gap-3 text-sm font-semibold text-peacock-700';
  const arrow = (
    <ArrowRight aria-hidden size={16} className="transition-transform group-hover:translate-x-1" />
  );
  if (matchedExpense) {
    return (
      <section className="card">
        <h2 className="font-bold">Paid by an employee</h2>
        <p className="mt-2 text-sm text-ink-600">
          The employee is reimbursed, so nothing is paid to the vendor.
        </p>
        <Link to={`/expenses/${matchedExpense.id}`} className={link}>
          Open {matchedExpense.number}
          {arrow}
        </Link>
      </section>
    );
  }
  if (!payment) return null;
  return (
    <PaymentCard title="Payment to the vendor" payment={payment} firstStep="Verified">
      <Link to={`/payments?status=${payment.status}&search=${payment.number}`} className={link}>
        Go to the payment
        {arrow}
      </Link>
    </PaymentCard>
  );
}

function ReopenButton({ invoice }: { invoice: InvoiceDetail }) {
  const reopen = useReopenInvoice(invoice.id);
  const moneyReleased = invoice.payment !== null && invoice.payment.status !== 'READY';
  if (invoice.status === 'RECEIVED' || moneyReleased) return null;
  return (
    <SubmitButton
      type="button"
      className="btn-secondary w-full"
      pending={reopen.isPending}
      onClick={() =>
        reopen.mutate(undefined, {
          onSuccess: () => toast.success(`${invoice.number} is waiting for review again`),
          onError: (error) => toast.error(errorMessage(error)),
        })
      }
    >
      <Undo2 aria-hidden size={16} />
      Reopen to make changes
    </SubmitButton>
  );
}
