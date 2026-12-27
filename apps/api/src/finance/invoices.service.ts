import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  companyToday,
  type InvoiceDetail,
  type InvoiceInput,
  type InvoiceListItem,
  type InvoiceQuery,
  type InvoiceReviewInput,
  type InvoiceSummary,
  type Page,
  type SessionUser,
} from '@finance/shared';
import { AuditService } from '../audit/audit.service.js';
import { BudgetTracker } from '../budgets/budget-tracker.js';
import { formatReference, fromDateText, parseReference, toDateText } from '../common/reference.js';
import { withUniqueConflict } from '../common/unique-conflict.js';
import { cleanFileName, type UploadedDocument } from '../common/upload.js';
import { detectDocumentType } from '../expenses/document-type.js';
import { normalize } from '../expenses/expense-checks.js';
import { Prisma } from '../generated/prisma/client.js';
import { type DbClient, PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { findInvoiceWarnings, findPossibleMatches } from './invoice-matching.js';
import { paymentInfoSelect, toPaymentInfo } from './payment-format.js';

const CONFLICTS = {
  numberKey: 'This invoice from this vendor is already recorded',
  expenseId: 'This expense already settles another invoice',
};

const invoiceInclude = {
  vendor: { select: { id: true, name: true, nameKey: true } },
  department: { select: { id: true, name: true } },
  enteredBy: { select: { fullName: true } },
  reviewedBy: { select: { fullName: true } },
  expense: { select: { id: true, number: true } },
  payment: { select: paymentInfoSelect },
} satisfies Prisma.InvoiceInclude;

type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

/** Verified invoices whose money has not left yet, plus those still to be reviewed. */
const unsettled = {
  OR: [{ status: 'RECEIVED' }, { payment: { status: { not: 'PAID' } } }],
} satisfies Prisma.InvoiceWhereInput;

/** Whoever entered or last changed an invoice cannot also review it. */
const reviewableBy = (viewer: SessionUser) =>
  ({ status: 'RECEIVED', enteredById: { not: viewer.id } }) satisfies Prisma.InvoiceWhereInput;

@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly budgets: BudgetTracker,
  ) {}

  async list(query: InvoiceQuery): Promise<Page<InvoiceListItem>> {
    const { search, status, paymentStatus, vendorId, page, pageSize } = query;
    const number = parseReference('INV', search);
    const where: Prisma.InvoiceWhereInput = {
      status,
      vendorId,
      payment: paymentStatus ? { status: paymentStatus } : undefined,
      OR: search
        ? [
            { invoiceNumber: { contains: search, mode: 'insensitive' } },
            { vendor: { name: { contains: search, mode: 'insensitive' } } },
            ...(number ? [{ number }] : []),
          ]
        : undefined,
    };
    const [rows, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        include: invoiceInclude,
        orderBy: { number: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return { items: rows.map(toListItem), total, page, pageSize };
  }

  async summary(viewer: SessionUser): Promise<InvoiceSummary> {
    const [toReview, unpaid, overdue] = await Promise.all([
      this.prisma.invoice.count({ where: reviewableBy(viewer) }),
      this.prisma.payment.aggregate({
        where: { invoiceId: { not: null }, status: { not: 'PAID' } },
        _sum: { amount: true },
      }),
      this.prisma.invoice.count({
        where: { ...unsettled, dueDate: { lt: fromDateText(companyToday()) } },
      }),
    ]);
    return {
      toReview,
      unpaidTotal: (unpaid._sum.amount ?? new Prisma.Decimal(0)).toFixed(2),
      overdue,
    };
  }

  async get(id: string, viewer: SessionUser): Promise<InvoiceDetail> {
    const row = await this.prisma.invoice.findUnique({ where: { id }, include: invoiceInclude });
    if (!row) throw new NotFoundException('Invoice not found');
    return this.toDetail(row, viewer);
  }

  async create(input: InvoiceInput, actor: SessionUser): Promise<InvoiceDetail> {
    const row = await withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        await assertChoices(tx, input);
        const created = await tx.invoice.create({
          data: { ...toColumns(input), enteredById: actor.id },
          include: invoiceInclude,
        });
        await this.record(tx, actor, 'invoice.created', created.id, undefined, snapshot(created));
        return created;
      }),
    );
    return this.toDetail(row, actor);
  }

  async update(id: string, input: InvoiceInput, actor: SessionUser): Promise<InvoiceDetail> {
    const row = await withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        const before = await lockReceived(tx, id);
        await assertChoices(tx, input, before);
        const updated = await tx.invoice.update({
          where: { id },
          data: { ...toColumns(input), enteredById: actor.id },
          include: invoiceInclude,
        });
        await this.record(tx, actor, 'invoice.updated', id, snapshot(before), snapshot(updated));
        return updated;
      }),
    );
    return this.toDetail(row, actor);
  }

  /** Adds the vendor's document, or replaces the current one. */
  async setDocument(
    id: string,
    file: UploadedDocument,
    actor: SessionUser,
  ): Promise<InvoiceDetail> {
    const documentType = detectDocumentType(file.content);
    if (!documentType) throw new UnsupportedMediaTypeException('Upload a PDF, JPEG or PNG file');
    if ((await this.prisma.invoice.count({ where: { id } })) === 0) {
      throw new NotFoundException('Invoice not found');
    }

    const documentKey = `invoices/${id}/${randomUUID()}`;
    await this.storage.put(documentKey, file.content, documentType);
    let result: { row: InvoiceRow; oldKey: string | null };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const before = await lockReceived(tx, id);
        const row = await tx.invoice.update({
          where: { id },
          data: {
            documentKey,
            documentName: cleanFileName(file.name),
            documentType,
            documentSize: file.content.length,
            documentHash: createHash('sha256').update(file.content).digest('hex'),
            enteredById: actor.id,
          },
          include: invoiceInclude,
        });
        await this.record(
          tx,
          actor,
          'invoice.document_set',
          id,
          { document: before.documentHash },
          { document: row.documentHash, fileName: row.documentName },
        );
        return { row, oldKey: before.documentKey };
      });
    } catch (error) {
      await this.discardFile(documentKey);
      throw error;
    }
    if (result.oldKey) await this.discardFile(result.oldKey);
    return this.toDetail(result.row, actor);
  }

  async documentLink(id: string): Promise<{ url: string }> {
    const row = await this.prisma.invoice.findUnique({ where: { id } });
    if (!row?.documentKey || !row.documentName || !row.documentType) {
      throw new NotFoundException('Document not found');
    }
    return { url: await this.storage.link(row.documentKey, row.documentName, row.documentType) };
  }

  async review(id: string, input: InvoiceReviewInput, actor: SessionUser): Promise<InvoiceDetail> {
    const row = await withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        const invoice = await lockReceived(tx, id);
        if (invoice.enteredById === actor.id) {
          throw new ConflictException(
            'You entered or last changed this invoice, so someone else has to review it',
          );
        }
        const reviewed = { reviewedById: actor.id, reviewedAt: new Date() };
        let data: Prisma.InvoiceUncheckedUpdateInput;
        if (input.decision === 'VERIFY') {
          if (!invoice.documentKey) {
            throw new ConflictException('Attach the invoice document before verifying it');
          }
          await tx.payment.create({ data: { invoiceId: id, amount: invoice.amount } });
          data = { status: 'VERIFIED' };
        } else if (input.decision === 'MATCH') {
          await assertSettles(tx, input.expenseId, invoice.amount);
          data = { status: 'MATCHED', expenseId: input.expenseId };
        } else {
          data = { status: 'REJECTED', reviewComment: input.comment };
        }
        const updated = await tx.invoice.update({
          where: { id },
          data: { ...data, ...reviewed },
          include: invoiceInclude,
        });
        await this.record(tx, actor, `invoice.${updated.status.toLowerCase()}`, id, undefined, {
          ...snapshot(updated),
          comment: updated.reviewComment,
          expense: updated.expense ? formatReference('EXP', updated.expense.number) : null,
        });
        // A matched invoice is already counted through its expense.
        if (updated.status === 'VERIFIED') {
          await this.budgets.update(tx, updated.departmentId, updated.invoiceDate);
        }
        return updated;
      }),
    );
    return this.toDetail(row, actor);
  }

  /** Undoes a review, as long as no payment has been authorized. */
  async reopen(id: string, actor: SessionUser): Promise<InvoiceDetail> {
    const row = await this.prisma.$transaction(async (tx) => {
      const invoice = await lockInvoice(tx, id);
      if (invoice.status === 'RECEIVED') {
        throw new ConflictException('This invoice is already waiting for review');
      }
      // The database checks the status at the moment of deletion, so an authorization that
      // happens at the same time is never lost.
      const removed = await tx.payment.deleteMany({ where: { invoiceId: id, status: 'READY' } });
      if (invoice.status === 'VERIFIED' && removed.count === 0) {
        throw new ConflictException('The payment for this invoice is already authorized');
      }
      const updated = await tx.invoice.update({
        where: { id },
        data: {
          status: 'RECEIVED',
          reviewedById: null,
          reviewedAt: null,
          reviewComment: null,
          expenseId: null,
        },
        include: invoiceInclude,
      });
      await this.record(tx, actor, 'invoice.reopened', id, { status: invoice.status });
      if (invoice.status === 'VERIFIED') {
        await this.budgets.update(tx, updated.departmentId, updated.invoiceDate);
      }
      return updated;
    });
    return this.toDetail(row, actor);
  }

  private async toDetail(row: InvoiceRow, viewer: SessionUser): Promise<InvoiceDetail> {
    // Nothing can change once money is on its way, so there is nothing left to warn about.
    const open = row.status === 'RECEIVED' || row.payment?.status === 'READY';
    return {
      ...toListItem(row),
      description: row.description,
      document:
        row.documentName && row.documentType && row.documentSize !== null
          ? {
              fileName: row.documentName,
              contentType: row.documentType,
              size: row.documentSize,
            }
          : null,
      enteredBy: row.enteredBy.fullName,
      reviewedBy: row.reviewedBy?.fullName ?? null,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      reviewComment: row.reviewComment,
      matchedExpense: row.expense
        ? { id: row.expense.id, number: formatReference('EXP', row.expense.number) }
        : null,
      payment: row.payment ? toPaymentInfo(row.payment) : null,
      warnings: open ? await findInvoiceWarnings(this.prisma, row) : [],
      possibleMatches: open ? await findPossibleMatches(this.prisma, row) : [],
      budgetImpact:
        row.status === 'RECEIVED'
          ? await this.budgets.impact(this.prisma, row.departmentId, row.invoiceDate, row.amount)
          : [],
      canReview: row.status === 'RECEIVED' && row.enteredById !== viewer.id,
    };
  }

  private record(
    tx: DbClient,
    actor: SessionUser,
    action: string,
    entityId: string,
    before?: Prisma.InputJsonValue,
    after?: Prisma.InputJsonValue,
  ): Promise<void> {
    return this.audit.record(tx, {
      actorId: actor.id,
      action,
      entityType: 'Invoice',
      entityId,
      before,
      after,
    });
  }

  /** The database is already correct, so a leftover file must not fail the request. */
  private async discardFile(key: string): Promise<void> {
    try {
      await this.storage.delete(key);
    } catch (error) {
      this.logger.error(`Could not delete stored file ${key}`, error);
    }
  }
}

async function lockInvoice(tx: DbClient, id: string): Promise<InvoiceRow> {
  await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const row = await tx.invoice.findUnique({ where: { id }, include: invoiceInclude });
  if (!row) throw new NotFoundException('Invoice not found');
  return row;
}

async function lockReceived(tx: DbClient, id: string): Promise<InvoiceRow> {
  const row = await lockInvoice(tx, id);
  if (row.status !== 'RECEIVED') {
    throw new ConflictException('This invoice has been reviewed. Reopen it to make changes.');
  }
  return row;
}

/** Closed vendors and departments stay valid on invoices that already use them. */
async function assertChoices(tx: DbClient, input: InvoiceInput, before?: InvoiceRow) {
  if (input.vendorId !== before?.vendorId) {
    const vendor = await tx.vendor.count({ where: { id: input.vendorId, isActive: true } });
    if (vendor === 0) throw new BadRequestException('Choose an active vendor');
  }
  if (input.departmentId !== before?.departmentId) {
    const where = { id: input.departmentId, isActive: true };
    const department = await tx.department.count({ where });
    if (department === 0) throw new BadRequestException('Choose an open department');
  }
}

/** Approved expenses can no longer change, so a match never has to be checked again. */
async function assertSettles(tx: DbClient, expenseId: string, amount: Prisma.Decimal) {
  const expense = await tx.expense.findUnique({ where: { id: expenseId } });
  if (expense?.status !== 'APPROVED') {
    throw new ConflictException('Only an approved expense can settle an invoice');
  }
  if (!expense.amount.equals(amount)) {
    throw new ConflictException('The expense and the invoice have different amounts');
  }
}

function toColumns(input: InvoiceInput) {
  return {
    ...input,
    numberKey: normalize(input.invoiceNumber),
    invoiceDate: fromDateText(input.invoiceDate),
    dueDate: fromDateText(input.dueDate),
  };
}

function toListItem(row: InvoiceRow): InvoiceListItem {
  const paymentStatus = row.payment?.status ?? null;
  const settled = paymentStatus === 'PAID' || row.status === 'MATCHED' || row.status === 'REJECTED';
  const dueDate = toDateText(row.dueDate);
  return {
    id: row.id,
    number: formatReference('INV', row.number),
    invoiceNumber: row.invoiceNumber,
    vendor: { id: row.vendor.id, name: row.vendor.name },
    department: row.department,
    amount: row.amount.toFixed(2),
    invoiceDate: toDateText(row.invoiceDate),
    dueDate,
    status: row.status,
    paymentStatus,
    overdue: !settled && dueDate < companyToday(),
  };
}

function snapshot(row: InvoiceRow): Prisma.InputJsonObject {
  return {
    number: formatReference('INV', row.number),
    vendor: row.vendor.name,
    department: row.department.name,
    invoiceNumber: row.invoiceNumber,
    amount: row.amount.toFixed(2),
    invoiceDate: toDateText(row.invoiceDate),
    dueDate: toDateText(row.dueDate),
    description: row.description,
    document: row.documentHash,
  };
}
