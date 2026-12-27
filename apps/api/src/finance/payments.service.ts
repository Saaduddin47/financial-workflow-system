import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  companyToday,
  formatMoney,
  type Page,
  type Payment,
  type PaymentQuery,
  type PaymentSummary,
  type RecordPaymentInput,
  type Reimbursement,
  type ReimbursementQuery,
  type ReimbursementSummary,
  type SessionUser,
} from '@finance/shared';
import { AuditService } from '../audit/audit.service.js';
import { formatReference, fromDateText, parseReference, toDateText } from '../common/reference.js';
import { periodRange } from '../expenses/policy-rules.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { type DbClient, PrismaService } from '../prisma/prisma.service.js';
import { paymentInfoSelect, toPaymentInfo } from './payment-format.js';

const paymentInclude = {
  authorizedBy: { select: { fullName: true } },
  recordedBy: { select: { fullName: true } },
  expense: {
    select: {
      id: true,
      number: true,
      merchant: true,
      submitterId: true,
      submitter: { select: { fullName: true } },
    },
  },
  invoice: {
    select: {
      id: true,
      number: true,
      invoiceNumber: true,
      dueDate: true,
      vendor: { select: { name: true } },
    },
  },
} satisfies Prisma.PaymentInclude;

type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

/** Nobody handles a payment to themselves. */
const notPaidTo = (viewer: SessionUser) =>
  ({
    OR: [{ expenseId: null }, { expense: { submitterId: { not: viewer.id } } }],
  }) satisfies Prisma.PaymentWhereInput;

/** Whoever approved the expense or verified the invoice cannot also release the money. */
const authorizableBy = (viewer: SessionUser) =>
  ({
    status: 'READY',
    OR: [
      {
        expense: {
          submitterId: { not: viewer.id },
          approvalSteps: { none: { decidedById: viewer.id, superseded: false } },
        },
      },
      { invoice: { reviewedById: { not: viewer.id } } },
    ],
  }) satisfies Prisma.PaymentWhereInput;

/**
 * Payments are created when an expense is approved or an invoice is verified. The money itself
 * moves through the bank, and this keeps track of who released it and how it was paid.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(query: PaymentQuery, viewer: SessionUser): Promise<Page<Payment>> {
    const { status, kind, search, page, pageSize } = query;
    const where: Prisma.PaymentWhereInput = {
      status,
      expenseId: kind === 'EXPENSE' ? { not: null } : undefined,
      invoiceId: kind === 'INVOICE' ? { not: null } : undefined,
      OR: search ? matching(search) : undefined,
    };
    const orderBy: Prisma.PaymentOrderByWithRelationInput[] = {
      READY: [{ createdAt: 'asc' as const }],
      AUTHORIZED: [{ authorizedAt: 'asc' as const }],
      PAID: [{ paidOn: 'desc' as const }, { recordedAt: 'desc' as const }],
    }[status];
    const [rows, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        include: paymentInclude,
        orderBy: [...orderBy, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.payment.count({ where }),
    ]);
    const allowed = await this.prisma.payment.findMany({
      where: {
        id: { in: rows.map((row) => row.id) },
        AND: [status === 'READY' ? authorizableBy(viewer) : notPaidTo(viewer)],
      },
      select: { id: true },
    });
    const allowedIds = new Set(allowed.map((row) => row.id));
    const items = rows.map((row) => ({ ...toPayment(row), canAct: allowedIds.has(row.id) }));
    return { items, total, page, pageSize };
  }

  async summary(viewer: SessionUser): Promise<PaymentSummary> {
    const month = periodRange(fromDateText(companyToday()), 'MONTH');
    const [ready, authorized, paidThisMonth, waiting] = await Promise.all([
      this.sum({ status: 'READY' }),
      this.sum({ status: 'AUTHORIZED' }),
      this.sum({ status: 'PAID', paidOn: { gte: month.start, lt: month.end } }),
      this.prisma.payment.count({ where: authorizableBy(viewer) }),
    ]);
    return { ready, authorized, paidThisMonth, waiting };
  }

  async authorize(id: string, actor: SessionUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const payment = await lockPayment(tx, id);
      if (payment.status !== 'READY') {
        throw new ConflictException('This payment is already authorized');
      }
      const allowed = await tx.payment.count({ where: { id, AND: [authorizableBy(actor)] } });
      if (allowed === 0) {
        throw new ConflictException(
          'You reviewed this earlier or the money is for you, so someone else has to authorize it',
        );
      }
      await tx.payment.update({
        where: { id },
        data: { status: 'AUTHORIZED', authorizedById: actor.id, authorizedAt: new Date() },
      });
      await this.record(tx, actor, 'payment.authorized', payment);
    });
  }

  /** Takes back an authorization before the money is sent. */
  async cancelAuthorization(id: string, actor: SessionUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const payment = await lockPayment(tx, id);
      assertNotPaidTo(payment, actor);
      if (payment.status !== 'AUTHORIZED') {
        throw new ConflictException('Only an authorized payment that is not paid can be cancelled');
      }
      await tx.payment.update({
        where: { id },
        data: { status: 'READY', authorizedById: null, authorizedAt: null },
      });
      await this.record(tx, actor, 'payment.authorization_cancelled', payment);
    });
  }

  /** Records how it was paid. Can be used again to correct a mistake in the details. */
  async recordPaid(id: string, input: RecordPaymentInput, actor: SessionUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const payment = await lockPayment(tx, id);
      assertNotPaidTo(payment, actor);
      if (payment.status === 'READY') {
        throw new ConflictException('This payment has to be authorized first');
      }
      const updated = await tx.payment.update({
        where: { id },
        data: {
          ...input,
          paidOn: fromDateText(input.paidOn),
          status: 'PAID',
          recordedById: actor.id,
          recordedAt: new Date(),
        },
        include: paymentInclude,
      });
      const first = payment.status === 'AUTHORIZED';
      await this.record(
        tx,
        actor,
        first ? 'payment.paid' : 'payment.corrected',
        updated,
        first ? undefined : payment,
      );
      if (first && payment.expense) {
        await this.notifications.send(tx, [payment.expense.submitterId], {
          type: 'EXPENSE_PAID',
          title: `${formatReference('EXP', payment.expense.number)} was paid`,
          body: `${formatMoney(payment.amount.toFixed(2))} at ${payment.expense.merchant}. Reference: ${input.reference}`,
          expenseId: payment.expense.id,
        });
      }
    });
  }

  /** What the company owes or has paid back to the viewer. */
  async reimbursements(
    { page, pageSize }: ReimbursementQuery,
    viewer: SessionUser,
  ): Promise<Page<Reimbursement>> {
    const where = { expense: { submitterId: viewer.id } };
    const [rows, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        select: {
          ...paymentInfoSelect,
          id: true,
          amount: true,
          createdAt: true,
          expense: {
            select: {
              id: true,
              number: true,
              merchant: true,
              category: { select: { name: true } },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.payment.count({ where }),
    ]);
    const items = rows.flatMap(({ expense, ...row }) =>
      expense
        ? {
            ...toPaymentInfo(row),
            id: row.id,
            amount: row.amount.toFixed(2),
            approvedAt: row.createdAt.toISOString(),
            expense: {
              id: expense.id,
              number: formatReference('EXP', expense.number),
              merchant: expense.merchant,
              category: expense.category.name,
            },
          }
        : [],
    );
    return { items, total, page, pageSize };
  }

  async reimbursementSummary(viewer: SessionUser): Promise<ReimbursementSummary> {
    const year = periodRange(fromDateText(companyToday()), 'YEAR');
    const mine = { expense: { submitterId: viewer.id } };
    const [toCome, paid] = await Promise.all([
      this.sum({ ...mine, status: { not: 'PAID' } }),
      this.sum({ ...mine, status: 'PAID', paidOn: { gte: year.start, lt: year.end } }),
    ]);
    return { toCome: toCome.total, paidThisYear: paid.total };
  }

  private async sum(where: Prisma.PaymentWhereInput): Promise<{ count: number; total: string }> {
    const { _count, _sum } = await this.prisma.payment.aggregate({
      where,
      _count: true,
      _sum: { amount: true },
    });
    return { count: _count, total: (_sum.amount ?? new Prisma.Decimal(0)).toFixed(2) };
  }

  private record(
    tx: DbClient,
    actor: SessionUser,
    action: string,
    payment: PaymentRow,
    before?: PaymentRow,
  ): Promise<void> {
    return this.audit.record(tx, {
      actorId: actor.id,
      action,
      entityType: 'Payment',
      entityId: payment.id,
      before: before && snapshot(before),
      after: snapshot(payment),
    });
  }
}

async function lockPayment(tx: DbClient, id: string): Promise<PaymentRow> {
  await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const row = await tx.payment.findUnique({ where: { id }, include: paymentInclude });
  if (!row) throw new NotFoundException('Payment not found');
  return row;
}

function assertNotPaidTo(payment: PaymentRow, actor: SessionUser): void {
  if (payment.expense?.submitterId === actor.id) {
    throw new ConflictException('This money is for you, so someone else has to handle it');
  }
}

function matching(search: string): Prisma.PaymentWhereInput[] {
  const text = { contains: search, mode: 'insensitive' } as const;
  const payment = parseReference('PAY', search);
  const expense = parseReference('EXP', search);
  const invoice = parseReference('INV', search);
  return [
    { reference: text },
    { expense: { submitter: { fullName: text } } },
    { expense: { merchant: text } },
    { invoice: { vendor: { name: text } } },
    { invoice: { invoiceNumber: text } },
    ...(payment ? [{ number: payment }] : []),
    ...(expense ? [{ expense: { number: expense } }] : []),
    ...(invoice ? [{ invoice: { number: invoice } }] : []),
  ];
}

function describeSource({ expense, invoice }: PaymentRow): Pick<Payment, 'payee' | 'source'> {
  if (expense) {
    const number = formatReference('EXP', expense.number);
    return {
      payee: expense.submitter.fullName,
      source: { id: expense.id, number, title: expense.merchant },
    };
  }
  // A database constraint guarantees that every payment has one or the other.
  if (!invoice) throw new Error('Payment without an expense or invoice');
  return {
    payee: invoice.vendor.name,
    source: {
      id: invoice.id,
      number: formatReference('INV', invoice.number),
      title: `Invoice ${invoice.invoiceNumber}`,
    },
  };
}

function toPayment(row: PaymentRow): Omit<Payment, 'canAct'> {
  return {
    ...toPaymentInfo(row),
    ...describeSource(row),
    id: row.id,
    kind: row.expense ? 'EXPENSE' : 'INVOICE',
    amount: row.amount.toFixed(2),
    dueDate: row.invoice ? toDateText(row.invoice.dueDate) : null,
    authorizedBy: row.authorizedBy?.fullName ?? null,
    authorizedAt: row.authorizedAt?.toISOString() ?? null,
    recordedBy: row.recordedBy?.fullName ?? null,
  };
}

function snapshot(row: PaymentRow): Prisma.InputJsonObject {
  const { payee, source } = describeSource(row);
  const { number, paidOn, method, reference } = toPaymentInfo(row);
  const amount = row.amount.toFixed(2);
  return { number, payee, source: source.number, amount, paidOn, method, reference };
}
