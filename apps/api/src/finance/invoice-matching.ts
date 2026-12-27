import type { InvoiceDetail, InvoiceMatch } from '@finance/shared';
import { formatReference, toDateText } from '../common/reference.js';
import { normalize } from '../expenses/expense-checks.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { DbClient } from '../prisma/prisma.service.js';

const DAY_MS = 86_400_000;
const NEARBY_DAYS = 30;
const SHORTEST_NAME = 3;

export interface MatchableInvoice {
  id: string;
  numberKey: string;
  amount: Prisma.Decimal;
  invoiceDate: Date;
  documentHash: string | null;
  vendor: { id: string; nameKey: string };
}

const nearby = (date: Date) => ({
  gte: new Date(date.getTime() - NEARBY_DAYS * DAY_MS),
  lte: new Date(date.getTime() + NEARBY_DAYS * DAY_MS),
});

/** "IndiGo" and "IndiGo Airlines" are probably the same business. */
function similarNames(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= SHORTEST_NAME && long.includes(short);
}

/** Expenses that may be the same purchase, meaning an employee already paid this invoice. */
export async function findPossibleMatches(
  db: DbClient,
  invoice: MatchableInvoice,
): Promise<InvoiceMatch[]> {
  const { numberKey, amount, documentHash, vendor } = invoice;
  const rows = await db.expense.findMany({
    where: {
      status: { notIn: ['DRAFT', 'REJECTED'] },
      invoice: null,
      OR: [
        { invoiceKey: { endsWith: `|${numberKey}` } },
        { amount, expenseDate: nearby(invoice.invoiceDate) },
        ...(documentHash ? [{ documents: { some: { sha256: documentHash } } }] : []),
      ],
    },
    include: {
      submitter: { select: { fullName: true } },
      documents: { select: { sha256: true } },
    },
    orderBy: { number: 'desc' },
    take: 50,
  });

  return rows.flatMap((expense) => {
    const sameAmount = expense.amount.equals(amount);
    const similar = similarNames(normalize(expense.merchant), vendor.nameKey);
    const sameNumber = expense.invoiceKey?.endsWith(`|${numberKey}`) ?? false;
    let reason: string;
    if (documentHash && expense.documents.some((file) => file.sha256 === documentHash)) {
      reason = 'The same document is attached';
    } else if (sameNumber && (similar || sameAmount)) {
      reason = 'Same invoice number';
    } else if (sameAmount && similar) {
      reason = 'Same amount and a similar name';
    } else {
      return [];
    }
    return {
      reason,
      canMatch: expense.status === 'APPROVED' && sameAmount,
      expense: {
        id: expense.id,
        number: formatReference('EXP', expense.number),
        merchant: expense.merchant,
        amount: expense.amount.toFixed(2),
        expenseDate: toDateText(expense.expenseDate),
        submitter: expense.submitter.fullName,
        status: expense.status,
      },
    };
  });
}

/** An exact repeat is refused outright. These are the less certain signs of one. */
export async function findInvoiceWarnings(
  db: DbClient,
  invoice: MatchableInvoice,
): Promise<InvoiceDetail['warnings']> {
  const others = { id: { not: invoice.id }, status: { not: 'REJECTED' } } as const;
  const sameFile = invoice.documentHash
    ? await db.invoice.findFirst({ where: { ...others, documentHash: invoice.documentHash } })
    : null;
  const sameAmount = await db.invoice.findFirst({
    where: {
      ...others,
      vendorId: invoice.vendor.id,
      amount: invoice.amount,
      invoiceDate: nearby(invoice.invoiceDate),
    },
  });
  const warn = (message: string, { id, number }: { id: string; number: number }) => ({
    message,
    related: { id, number: formatReference('INV', number) },
  });
  return [
    ...(sameFile ? [warn('The same document is attached to another invoice', sameFile)] : []),
    ...(sameAmount && sameAmount.id !== sameFile?.id
      ? [warn('Same vendor and amount as another invoice from around that date', sameAmount)]
      : []),
  ];
}
