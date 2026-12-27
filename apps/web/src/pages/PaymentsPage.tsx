import {
  companyToday,
  formatMoney,
  PAYMENT_KINDS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type Payment,
  type PaymentStatus,
  recordPaymentSchema,
} from '@finance/shared';
import {
  BadgeCheck,
  Banknote,
  CircleCheckBig,
  LockKeyhole,
  Pencil,
  Store,
  Undo2,
  Wallet,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  useAuthorizePayment,
  useCancelAuthorization,
  usePayments,
  usePaymentSummary,
  useRecordPayment,
} from '../api/finance';
import { Avatar } from '../components/Avatar';
import { StatCard } from '../components/charts';
import {
  EmptyState,
  ErrorState,
  FormError,
  PageHeader,
  SubmitButton,
} from '../components/feedback';
import { FormButtons, SelectField, TextField } from '../components/Field';
import { paidText } from '../components/finance-ui';
import { IconTile } from '../components/IconTile';
import { ListSkeleton, Pager, SearchBox, Tabs } from '../components/list-controls';
import { SidePanel } from '../components/SidePanel';
import { errorMessage, type FieldErrors, readForm, validate } from '../lib/form';
import { formatDate, formatDateTime } from '../lib/format';
import { PAYMENT_METHOD_LABELS } from '../lib/labels';
import { useFilters } from '../lib/use-filters';

const PAGE_SIZE = 10;

const TABS: { value: PaymentStatus; label: string }[] = [
  { value: 'READY', label: 'To authorize' },
  { value: 'AUTHORIZED', label: 'To pay' },
  { value: 'PAID', label: 'Paid' },
];

const EMPTY: Record<PaymentStatus, { title: string; text: string }> = {
  READY: {
    title: 'Nothing to authorize',
    text: 'Approved expenses and verified invoices appear here.',
  },
  AUTHORIZED: { title: 'Nothing to pay', text: 'Payments appear here once they are authorized.' },
  PAID: { title: 'Nothing paid yet', text: 'Recorded payments and their references stay here.' },
};

export function PaymentsPage() {
  const { params, page, setFilter, search, setSearch } = useFilters();
  const status = PAYMENT_STATUSES.find((value) => value === params.get('status')) ?? 'READY';
  const kind = PAYMENT_KINDS.find((value) => value === params.get('kind'));
  const payments = usePayments({
    status,
    kind,
    search: params.get('search') ?? undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const [recording, setRecording] = useState<{ open: boolean; payment?: Payment }>({ open: false });
  const close = () => setRecording((current) => ({ ...current, open: false }));
  const filtered = Boolean(kind ?? params.get('search'));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        description="One person approves, another releases the money, and every reference is kept."
      />
      <Summary />
      <Tabs
        id="payment-tab"
        label="Which payments"
        tabs={TABS}
        value={status}
        onChange={(value) => setFilter('status', value === 'READY' ? '' : value)}
      />

      <section className="card p-0! sm:p-0!">
        <div className="grid gap-3 border-b border-ink-100 p-4 sm:grid-cols-[1fr_14rem]">
          <SearchBox
            label="Search payments"
            placeholder="Person, vendor, number or reference"
            value={search}
            onChange={setSearch}
          />
          <select
            aria-label="Filter by type"
            className="field mt-0!"
            value={kind ?? ''}
            onChange={(event) => setFilter('kind', event.target.value)}
          >
            <option value="">Everyone</option>
            <option value="EXPENSE">Employees</option>
            <option value="INVOICE">Vendors</option>
          </select>
        </div>
        {payments.isError ? (
          <ErrorState error={payments.error} onRetry={() => void payments.refetch()} />
        ) : !payments.data ? (
          <ListSkeleton />
        ) : payments.data.items.length === 0 ? (
          <EmptyState
            icon={CircleCheckBig}
            title={filtered ? 'Nothing matches' : EMPTY[status].title}
            text={
              filtered ? 'Try another tab, or clear the search and filter.' : EMPTY[status].text
            }
          />
        ) : (
          <ul
            className={`divide-y divide-ink-100 transition-opacity ${payments.isPlaceholderData ? 'opacity-50' : ''}`}
          >
            <AnimatePresence initial={false}>
              {payments.data.items.map((payment) => (
                <PaymentRow
                  key={payment.id}
                  payment={payment}
                  onRecord={() => setRecording({ open: true, payment })}
                />
              ))}
            </AnimatePresence>
          </ul>
        )}
        {payments.data && payments.data.total > 0 && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={payments.data.total}
            noun={['payment', 'payments']}
            onPage={(next) => setFilter('page', String(next))}
          />
        )}
      </section>

      <SidePanel
        open={recording.open}
        onClose={close}
        title={recording.payment?.status === 'PAID' ? 'Correct the details' : 'Record the payment'}
        description={
          recording.payment
            ? `${formatMoney(recording.payment.amount)} to ${recording.payment.payee}`
            : ''
        }
      >
        {recording.payment && (
          <RecordForm key={recording.payment.id} payment={recording.payment} onDone={close} />
        )}
      </SidePanel>
    </div>
  );
}

function Summary() {
  const { data } = usePaymentSummary();
  if (!data) {
    return (
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="skeleton h-40 rounded-2xl" />
        ))}
      </div>
    );
  }
  const cards = [
    { icon: LockKeyhole, label: 'to authorize', sum: data.ready, tone: 'plum' },
    { icon: Wallet, label: 'authorized, to pay', sum: data.authorized, tone: 'marigold' },
    { icon: BadgeCheck, label: 'paid this month', sum: data.paidThisMonth, tone: 'peacock' },
  ] as const;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {cards.map(({ icon, label, sum, tone }) => (
        <StatCard
          key={label}
          icon={icon}
          label={`${sum.count} ${label}`}
          value={formatMoney(sum.total)}
          tone={tone}
        />
      ))}
    </div>
  );
}

function PaymentRow({ payment, onRecord }: { payment: Payment; onRecord: () => void }) {
  const isExpense = payment.kind === 'EXPENSE';
  const overdue =
    payment.status !== 'PAID' && payment.dueDate !== null && payment.dueDate < companyToday();
  return (
    <motion.li
      layout
      exit={{ opacity: 0, x: 40 }}
      className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
        {isExpense ? <Avatar name={payment.payee} /> : <IconTile icon={Store} tone="marigold" />}
        <div className="min-w-0 flex-1 text-sm">
          <p className="truncate font-bold">{payment.payee}</p>
          <Link
            to={`/${isExpense ? 'expenses' : 'invoices'}/${payment.source.id}`}
            className="block truncate text-peacock-700 hover:underline"
          >
            {payment.source.number} · {payment.source.title}
          </Link>
          <p className="mt-0.5 text-xs text-ink-600">
            {payment.number}
            {payment.dueDate && payment.status !== 'PAID' && (
              <span className={overdue ? 'font-bold text-coral-700' : ''}>
                {' · '}
                {overdue ? 'Overdue since' : 'Due'} {formatDate(payment.dueDate)}
              </span>
            )}
            {payment.authorizedBy && payment.authorizedAt && (
              <>
                {' '}
                · Authorized by {payment.authorizedBy}, {formatDateTime(payment.authorizedAt)}
              </>
            )}
          </p>
          {payment.status === 'PAID' && (
            <p className="mt-0.5 text-xs break-words text-ink-600">
              {paidText(payment)} · Recorded by {payment.recordedBy}
            </p>
          )}
        </div>
        <p className="shrink-0 font-bold tabular-nums sm:text-lg">{formatMoney(payment.amount)}</p>
      </div>
      <div className="flex flex-wrap gap-2 lg:w-80 lg:justify-end">
        <Actions payment={payment} onRecord={onRecord} />
      </div>
    </motion.li>
  );
}

function Actions({ payment, onRecord }: { payment: Payment; onRecord: () => void }) {
  const authorize = useAuthorizePayment(payment.id);
  const cancel = useCancelAuthorization(payment.id);
  const onError = (error: Error) => toast.error(errorMessage(error));

  if (!payment.canAct) {
    // Nothing is left to do for a finished payment, so no explanation is needed.
    if (payment.status === 'PAID') return null;
    return (
      <p className="flex items-center gap-2 text-xs font-medium text-ink-600">
        <LockKeyhole aria-hidden size={15} className="shrink-0" />
        {payment.status === 'READY'
          ? 'You reviewed it or it is yours, so a colleague authorizes it'
          : 'This money is for you, so a colleague pays it'}
      </p>
    );
  }
  if (payment.status === 'READY') {
    return (
      <SubmitButton
        type="button"
        className="btn-primary w-full sm:w-auto"
        pending={authorize.isPending}
        onClick={() =>
          authorize.mutate(undefined, {
            onSuccess: () => toast.success(`You authorized ${payment.number}`),
            onError,
          })
        }
      >
        <BadgeCheck aria-hidden size={17} />
        Authorize
      </SubmitButton>
    );
  }
  if (payment.status === 'PAID') {
    return (
      <button type="button" className="btn-secondary" onClick={onRecord}>
        <Pencil aria-hidden size={15} />
        Correct details
      </button>
    );
  }
  return (
    <>
      <SubmitButton
        type="button"
        className="btn-secondary"
        pending={cancel.isPending}
        onClick={() =>
          cancel.mutate(undefined, {
            onSuccess: () => toast.success(`${payment.number} has to be authorized again`),
            onError,
          })
        }
      >
        <Undo2 aria-hidden size={16} />
        Take back
      </SubmitButton>
      <button type="button" className="btn-primary" onClick={onRecord}>
        <Banknote aria-hidden size={17} />
        Record payment
      </button>
    </>
  );
}

function RecordForm({ payment, onDone }: { payment: Payment; onDone: () => void }) {
  const record = useRecordPayment(payment.id);
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { data, errors } = validate(recordPaymentSchema, readForm(event.currentTarget));
    setErrors(errors ?? {});
    if (!data) return;
    record.mutate(data, {
      onSuccess: () => {
        toast.success(
          payment.status === 'PAID'
            ? `${payment.number} was corrected`
            : `${payment.number} was recorded as paid`,
        );
        onDone();
      },
    });
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <p className="rounded-xl bg-peacock-50 p-3 text-sm text-peacock-800">
        Send the money through your bank first. This records how it was paid
        {payment.kind === 'EXPENSE' && ' and tells the employee'}.
      </p>
      <SelectField
        label="Paid by"
        name="method"
        defaultValue={payment.method ?? 'BANK_TRANSFER'}
        error={errors.method}
      >
        {PAYMENT_METHODS.map((method) => (
          <option key={method} value={method}>
            {PAYMENT_METHOD_LABELS[method]}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Transaction reference"
        name="reference"
        autoComplete="off"
        hint="The UTR, UPI or cheque number."
        defaultValue={payment.reference ?? ''}
        error={errors.reference}
      />
      <TextField
        label="Date paid"
        name="paidOn"
        type="date"
        max={companyToday()}
        defaultValue={payment.paidOn ?? companyToday()}
        error={errors.paidOn}
      />
      <FormError error={record.error} />
      <FormButtons pending={record.isPending} onCancel={onDone} />
    </form>
  );
}
