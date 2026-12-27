import {
  formatMoney,
  type InvoiceListItem,
  type InvoiceQuery,
  type InvoiceSummary,
} from '@finance/shared';
import { CalendarClock, ClipboardCheck, FileText, Plus, Wallet } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useInvoices, useInvoiceSummary, useVendorOptions } from '../api/finance';
import { StatCard } from '../components/charts';
import { EmptyState, ErrorState, PageHeader } from '../components/feedback';
import { InvoiceBadge } from '../components/finance-ui';
import { IconTile } from '../components/IconTile';
import { ListSkeleton, Pager, SearchBox } from '../components/list-controls';
import { SidePanel } from '../components/SidePanel';
import { formatDate } from '../lib/format';
import { INVOICE_STAGE_LABELS, type InvoiceStage, invoiceStage } from '../lib/labels';
import type { Tone } from '../lib/tones';
import { useFilters } from '../lib/use-filters';
import { InvoiceForm } from './InvoiceForm';

const PAGE_SIZE = 10;

const STAGE_FILTERS: Record<InvoiceStage, Pick<InvoiceQuery, 'status' | 'paymentStatus'>> = {
  RECEIVED: { status: 'RECEIVED' },
  READY: { paymentStatus: 'READY' },
  AUTHORIZED: { paymentStatus: 'AUTHORIZED' },
  PAID: { paymentStatus: 'PAID' },
  MATCHED: { status: 'MATCHED' },
  REJECTED: { status: 'REJECTED' },
};
const STAGES = Object.keys(STAGE_FILTERS) as InvoiceStage[];

const STAGE_TONES: Record<InvoiceStage, Tone> = {
  RECEIVED: 'plum',
  READY: 'marigold',
  AUTHORIZED: 'peacock',
  PAID: 'peacock',
  MATCHED: 'peacock',
  REJECTED: 'coral',
};

export function InvoicesPage() {
  const navigate = useNavigate();
  const { params, page, setFilter, search, setSearch } = useFilters();
  const stage = STAGES.find((value) => value === params.get('stage'));
  const vendors = useVendorOptions();
  const summary = useInvoiceSummary();
  const invoices = useInvoices({
    ...(stage && STAGE_FILTERS[stage]),
    search: params.get('search') ?? undefined,
    vendorId: params.get('vendor') ?? undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const filtered = ['search', 'stage', 'vendor'].some((name) => params.get(name));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="Bills from vendors, from arrival to payment."
        action={
          <button type="button" className="btn-primary" onClick={() => setFilter('new', '1')}>
            <Plus aria-hidden size={18} />
            Add invoice
          </button>
        }
      />
      <Summary summary={summary.data} />

      <section className="card p-0! sm:p-0!">
        <div className="grid gap-3 border-b border-ink-100 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_repeat(2,13rem)]">
          <SearchBox
            label="Search invoices"
            placeholder="Vendor or invoice number"
            value={search}
            onChange={setSearch}
          />
          <select
            aria-label="Filter by vendor"
            className="field mt-0!"
            value={params.get('vendor') ?? ''}
            onChange={(event) => setFilter('vendor', event.target.value)}
          >
            <option value="">All vendors</option>
            {vendors.data?.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by stage"
            className="field mt-0!"
            value={stage ?? ''}
            onChange={(event) => setFilter('stage', event.target.value)}
          >
            <option value="">Any stage</option>
            {STAGES.map((value) => (
              <option key={value} value={value}>
                {INVOICE_STAGE_LABELS[value]}
              </option>
            ))}
          </select>
        </div>

        {invoices.isError ? (
          <ErrorState error={invoices.error} onRetry={() => void invoices.refetch()} />
        ) : !invoices.data ? (
          <ListSkeleton />
        ) : invoices.data.items.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={filtered ? 'Nothing matches' : 'No invoices yet'}
            text={
              filtered
                ? 'Try a different search, or clear one of the filters.'
                : 'Add the first invoice and attach the document from the vendor.'
            }
          />
        ) : (
          <ul
            className={`divide-y divide-ink-100 transition-opacity ${invoices.isPlaceholderData ? 'opacity-50' : ''}`}
          >
            {invoices.data.items.map((invoice) => (
              <InvoiceRow key={invoice.id} invoice={invoice} />
            ))}
          </ul>
        )}

        {invoices.data && invoices.data.total > 0 && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={invoices.data.total}
            noun={['invoice', 'invoices']}
            onPage={(next) => setFilter('page', String(next))}
          />
        )}
      </section>

      <SidePanel
        open={params.get('new') === '1'}
        onClose={() => setFilter('new', '')}
        title="Add an invoice"
        description="You attach the document next. Then a colleague reviews it."
      >
        <InvoiceForm
          onSaved={(invoice) => void navigate(`/invoices/${invoice.id}`, { replace: true })}
          onCancel={() => setFilter('new', '')}
        />
      </SidePanel>
    </div>
  );
}

function Summary({ summary }: { summary?: InvoiceSummary }) {
  if (!summary) {
    return (
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="skeleton h-40 rounded-2xl" />
        ))}
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <StatCard
        icon={ClipboardCheck}
        label="For you to review"
        value={summary.toReview}
        tone="plum"
      />
      <StatCard
        icon={Wallet}
        label="Verified and unpaid"
        value={formatMoney(summary.unpaidTotal)}
        tone="marigold"
      />
      <StatCard
        icon={CalendarClock}
        label="Past the due date"
        value={summary.overdue}
        tone="coral"
      />
    </div>
  );
}

function InvoiceRow({ invoice }: { invoice: InvoiceListItem }) {
  return (
    <li>
      <Link
        to={`/invoices/${invoice.id}`}
        className="group flex items-center gap-3 p-4 transition hover:bg-peacock-50/60 sm:gap-4"
      >
        <IconTile icon={FileText} tone={STAGE_TONES[invoiceStage(invoice)]} />
        <span className="min-w-0 flex-1 text-sm">
          <span className="block truncate font-semibold group-hover:text-peacock-700">
            {invoice.vendor.name}
          </span>
          <span className="block truncate text-ink-600">
            {invoice.invoiceNumber}
            <span className="hidden sm:inline"> · {invoice.department.name}</span>
          </span>
          <span
            className={`block truncate text-xs ${invoice.overdue ? 'font-bold text-coral-700' : 'text-ink-600'}`}
          >
            {invoice.overdue ? 'Overdue since' : 'Due'} {formatDate(invoice.dueDate)}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row-reverse sm:items-center sm:gap-4">
          <span className="font-bold tabular-nums sm:min-w-28 sm:text-right">
            {formatMoney(invoice.amount)}
          </span>
          <InvoiceBadge invoice={invoice} />
        </span>
      </Link>
    </li>
  );
}
