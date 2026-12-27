import type { InvoiceListItem, PaymentInfo, PaymentStatus } from '@finance/shared';
import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { formatDate } from '../lib/format';
import {
  INVOICE_STAGE_LABELS,
  type InvoiceStage,
  invoiceStage,
  PAYMENT_METHOD_LABELS,
} from '../lib/labels';

const STAGE_STYLES: Record<InvoiceStage, string> = {
  RECEIVED: 'bg-plum-50 text-plum-700',
  READY: 'bg-marigold-50 text-marigold-700',
  AUTHORIZED: 'bg-peacock-50 text-peacock-800',
  PAID: 'bg-peacock-700 text-white',
  MATCHED: 'bg-peacock-50 text-peacock-800',
  REJECTED: 'bg-coral-50 text-coral-700',
};

export function InvoiceBadge({
  invoice,
}: {
  invoice: Pick<InvoiceListItem, 'status' | 'paymentStatus'>;
}) {
  const stage = invoiceStage(invoice);
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${STAGE_STYLES[stage]}`}
    >
      {INVOICE_STAGE_LABELS[stage]}
    </span>
  );
}

const STEPS_DONE: Record<PaymentStatus, number> = { READY: 1, AUTHORIZED: 2, PAID: 3 };

/** Shows how far the money has come. */
export function PaymentProgress({
  status,
  firstStep = 'Approved',
}: {
  status: PaymentStatus;
  firstStep?: string;
}) {
  const done = STEPS_DONE[status];
  return (
    <ol className="isolate grid grid-cols-3 text-center text-xs font-semibold">
      {[firstStep, 'Authorized', 'Paid'].map((step, index) => {
        const reached = index < done;
        return (
          <li key={step} className="relative">
            {index > 0 && (
              <span
                aria-hidden
                className="absolute top-3 right-1/2 h-1 w-full overflow-hidden bg-ink-100"
              >
                {reached && (
                  <motion.span
                    className="block h-full origin-left bg-linear-to-r from-peacock-400 to-marigold-400"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.5, delay: index * 0.2 }}
                  />
                )}
              </span>
            )}
            <span
              aria-hidden
              className={`relative z-10 mx-auto flex size-7 items-center justify-center rounded-full ${reached ? 'bg-peacock-700 text-white' : 'border-2 border-ink-200 bg-white'}`}
            >
              {reached && <Check size={14} strokeWidth={3} />}
            </span>
            <span className={`mt-1.5 block ${reached ? 'text-ink-950' : 'text-ink-600'}`}>
              {step}
              <span className="sr-only">{reached ? ', done' : ', not yet'}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** One line such as "Bank transfer on 27 Dec 2026 · UTR-1234", or null before it is paid. */
export function paidText({ method, paidOn, reference }: PaymentInfo): string | null {
  if (!method || !paidOn) return null;
  return `${PAYMENT_METHOD_LABELS[method]} on ${formatDate(paidOn)} · ${reference}`;
}

export function PaymentCard({
  title,
  payment,
  firstStep,
  children,
}: {
  title: string;
  payment: PaymentInfo;
  firstStep?: string;
  children?: ReactNode;
}) {
  const paid = paidText(payment);
  return (
    <section className="card">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="font-bold">{title}</h2>
        <span className="text-xs font-semibold text-ink-600">{payment.number}</span>
      </div>
      <PaymentProgress status={payment.status} firstStep={firstStep} />
      {paid && (
        <p className="mt-5 rounded-xl bg-peacock-50 p-3 text-sm font-medium break-words text-peacock-800">
          {paid}
        </p>
      )}
      {children}
    </section>
  );
}
