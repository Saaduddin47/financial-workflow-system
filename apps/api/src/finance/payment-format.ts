import type { PaymentInfo } from '@finance/shared';
import { formatReference, toDateText } from '../common/reference.js';
import type { Prisma } from '../generated/prisma/client.js';

export const paymentInfoSelect = {
  number: true,
  status: true,
  paidOn: true,
  method: true,
  reference: true,
} satisfies Prisma.PaymentSelect;

type InfoRow = Prisma.PaymentGetPayload<{ select: typeof paymentInfoSelect }>;

export function toPaymentInfo(row: InfoRow): PaymentInfo {
  return {
    number: formatReference('PAY', row.number),
    status: row.status,
    paidOn: row.paidOn ? toDateText(row.paidOn) : null,
    method: row.method,
    reference: row.reference,
  };
}
