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
  EDITABLE_STATUSES,
  type ExpenseDetail,
  type ExpenseInput,
  type ExpenseListItem,
  type ExpenseQuery,
  type ExpenseSummary,
  MAX_DOCUMENTS_PER_EXPENSE,
  type Page,
  periodRange,
  type SessionUser,
  type SubmitExpenseInput,
} from '@finance/shared';
import { actionableBy, ApprovalFlow } from '../approvals/approval-flow.js';
import { AuditService } from '../audit/audit.service.js';
import { BudgetTracker } from '../budgets/budget-tracker.js';
import { formatReference, fromDateText, parseReference, toDateText } from '../common/reference.js';
import { withUniqueConflict } from '../common/unique-conflict.js';
import { cleanFileName, type UploadedDocument } from '../common/upload.js';
import { paymentInfoSelect, toPaymentInfo } from '../finance/payment-format.js';
import { Prisma } from '../generated/prisma/client.js';
import { teamIds } from '../people/employees.service.js';
import { type DbClient, PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { detectDocumentType } from './document-type.js';
import { ExpenseChecks, invoiceKey } from './expense-checks.js';
import { formatNumber, listSelect, toListFields } from './expense-format.js';
import type { Finding } from './policy-rules.js';

const SUBMISSION_LOCK_ID = 420_002;

const detailSelect = {
  ...listSelect,
  submitterId: true,
  categoryId: true,
  invoiceNumber: true,
  invoiceKey: true,
  description: true,
  department: { select: { id: true, name: true } },
  documents: {
    select: { id: true, fileName: true, contentType: true, size: true, sha256: true },
    orderBy: { createdAt: 'asc' },
  },
  findings: {
    select: { effect: true, message: true, relatedExpenseId: true },
    orderBy: [{ effect: 'asc' }, { createdAt: 'asc' }],
  },
  submissionNote: true,
  payment: { select: paymentInfoSelect },
  invoice: { select: { id: true, number: true } },
  approvalSteps: {
    select: {
      id: true,
      round: true,
      level: true,
      status: true,
      approver: { select: { fullName: true } },
      poolRole: true,
      dueAt: true,
      escalatedAt: true,
      decidedBy: { select: { fullName: true } },
      decidedAt: true,
      comment: true,
    },
    orderBy: [{ round: 'asc' }, { position: 'asc' }],
  },
} satisfies Prisma.ExpenseSelect;

type DetailRow = Prisma.ExpenseGetPayload<{ select: typeof detailSelect }>;

@Injectable()
export class ExpensesService {
  private readonly logger = new Logger(ExpensesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly checks: ExpenseChecks,
    private readonly flow: ApprovalFlow,
    private readonly budgets: BudgetTracker,
  ) {}

  async list(query: ExpenseQuery, viewer: SessionUser): Promise<Page<ExpenseListItem>> {
    const { scope, search, status, paymentStatus, categoryId, page, pageSize } = query;
    const number = parseReference('EXP', search);
    const where: Prisma.ExpenseWhereInput = {
      AND: [
        scope === 'mine'
          ? { submitterId: viewer.id }
          : { AND: [await this.visibleTo(viewer), { submitterId: { not: viewer.id } }] },
        { status, categoryId },
        paymentStatus ? { payment: { status: paymentStatus } } : {},
        search
          ? {
              OR: [
                { merchant: { contains: search, mode: 'insensitive' } },
                { submitter: { fullName: { contains: search, mode: 'insensitive' } } },
                ...(number ? [{ number }] : []),
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        select: { ...listSelect, _count: { select: { documents: true, findings: true } } },
        orderBy: [{ number: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.expense.count({ where }),
    ]);
    const items = rows.map(({ _count, ...row }) => ({
      ...toListFields(row),
      documentCount: _count.documents,
      flagCount: _count.findings,
    }));
    return { items, total, page, pageSize };
  }

  async summary(viewer: SessionUser): Promise<ExpenseSummary> {
    const month = periodRange(fromDateText(companyToday()), 'MONTH');
    const [counts, groups, categories] = await Promise.all([
      this.prisma.expense.groupBy({
        by: ['status'],
        where: { submitterId: viewer.id },
        _count: true,
      }),
      this.prisma.expense.groupBy({
        by: ['categoryId'],
        where: {
          submitterId: viewer.id,
          status: { notIn: ['DRAFT', 'REJECTED'] },
          expenseDate: { gte: month.start, lt: month.end },
        },
        _sum: { amount: true },
        orderBy: { _sum: { amount: 'desc' } },
      }),
      this.prisma.expenseCategory.findMany({ select: { id: true, name: true } }),
    ]);
    const names = new Map(categories.map((category) => [category.id, category.name]));
    const amounts = groups.map((group) => ({
      name: names.get(group.categoryId) ?? 'Other',
      amount: group._sum.amount ?? new Prisma.Decimal(0),
    }));
    const count = (status: DetailRow['status']) =>
      counts.find((group) => group.status === status)?._count ?? 0;
    return {
      drafts: count('DRAFT'),
      inReview: count('SUBMITTED'),
      needsReply: count('INFO_REQUESTED'),
      monthTotal: amounts
        .reduce((sum, { amount }) => sum.add(amount), new Prisma.Decimal(0))
        .toFixed(2),
      monthByCategory: amounts.map(({ name, amount }) => ({ name, amount: amount.toFixed(2) })),
    };
  }

  async get(id: string, viewer: SessionUser): Promise<ExpenseDetail> {
    return this.toDetail(await this.findVisible(id, viewer), viewer);
  }

  async create(input: ExpenseInput, actor: SessionUser): Promise<ExpenseDetail> {
    const row = await this.prisma.$transaction(async (tx) => {
      await assertCategory(tx, input.categoryId);
      const created = await tx.expense.create({
        data: { ...toColumns(input), submitterId: actor.id },
        select: detailSelect,
      });
      await this.record(tx, actor, 'expense.created', created.id, undefined, snapshot(created));
      return created;
    });
    return this.toDetail(row, actor);
  }

  async update(id: string, input: ExpenseInput, actor: SessionUser): Promise<ExpenseDetail> {
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await lockOwn(tx, id, actor, EDITABLE_STATUSES);
      await assertCategory(tx, input.categoryId);
      const updated = await tx.expense.update({
        where: { id },
        data: toColumns(input),
        select: detailSelect,
      });
      await this.record(tx, actor, 'expense.updated', id, snapshot(before), snapshot(updated));
      return updated;
    });
    return this.toDetail(row, actor);
  }

  async remove(id: string, actor: SessionUser): Promise<void> {
    const keys = await this.prisma.$transaction(async (tx) => {
      const before = await lockOwn(tx, id, actor, ['DRAFT']);
      const documents = await tx.expenseDocument.findMany({ where: { expenseId: id } });
      await tx.expense.delete({ where: { id } });
      await this.record(tx, actor, 'expense.deleted', id, snapshot(before));
      return documents.map((document) => document.storageKey);
    });
    await Promise.all(keys.map((key) => this.discardFile(key)));
  }

  async submit(
    id: string,
    { note }: SubmitExpenseInput,
    actor: SessionUser,
  ): Promise<ExpenseDetail> {
    const row = await this.prisma.$transaction(async (tx) => {
      // Limits and duplicates depend on other expenses, so submissions are checked one at a time.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUBMISSION_LOCK_ID}::bigint)`;
      const draft = await lockOwn(tx, id, actor, EDITABLE_STATUSES);
      await assertCategory(tx, draft.categoryId);
      const submitter = await tx.user.findUniqueOrThrow({ where: { id: actor.id } });
      const findings = await this.checks.run(tx, draft, submitter.role);
      const blocking = findings.filter((finding) => finding.effect === 'BLOCK');
      if (blocking.length > 0) {
        throw new ConflictException(blocking.map((finding) => finding.message).join('. '));
      }
      await tx.expense.update({
        where: { id },
        data: {
          status: 'SUBMITTED',
          submittedAt: new Date(),
          submissionNote: note,
          departmentId: submitter.departmentId,
          findings: { deleteMany: {}, create: findings },
        },
      });
      await this.flow.start(tx, id);
      const submitted = await tx.expense.findUniqueOrThrow({
        where: { id },
        select: detailSelect,
      });
      await this.record(tx, actor, 'expense.submitted', id, undefined, {
        ...snapshot(submitted),
        note,
        flags: findings.map((finding) => finding.message),
      });
      return submitted;
    });
    return this.toDetail(row, actor);
  }

  async withdraw(id: string, actor: SessionUser): Promise<ExpenseDetail> {
    const row = await this.prisma.$transaction(async (tx) => {
      await lockOwn(tx, id, actor, ['SUBMITTED', 'INFO_REQUESTED']);
      await this.flow.cancel(tx, id);
      const draft = await tx.expense.update({
        where: { id },
        data: {
          status: 'DRAFT',
          submittedAt: null,
          submissionNote: null,
          departmentId: null,
          findings: { deleteMany: {} },
        },
        select: detailSelect,
      });
      await this.record(tx, actor, 'expense.withdrawn', id);
      return draft;
    });
    return this.toDetail(row, actor);
  }

  async addDocument(
    id: string,
    file: UploadedDocument,
    actor: SessionUser,
  ): Promise<ExpenseDetail> {
    const contentType = detectDocumentType(file.content);
    if (!contentType) {
      throw new UnsupportedMediaTypeException('Upload a PDF, JPEG or PNG file');
    }
    // Checked before uploading so a stranger's request never reaches storage.
    const owned = await this.prisma.expense.count({ where: { id, submitterId: actor.id } });
    if (owned === 0) throw new NotFoundException('Expense not found');

    const storageKey = `expenses/${id}/${randomUUID()}`;
    await this.storage.put(storageKey, file.content, contentType);
    try {
      const row = await withUniqueConflict({ sha256: 'This file is already attached' }, () =>
        this.prisma.$transaction(async (tx) => {
          const draft = await lockOwn(tx, id, actor, EDITABLE_STATUSES);
          if (draft.documents.length >= MAX_DOCUMENTS_PER_EXPENSE) {
            throw new ConflictException(
              `An expense can have up to ${MAX_DOCUMENTS_PER_EXPENSE} documents`,
            );
          }
          const document = {
            fileName: cleanFileName(file.name),
            contentType,
            size: file.content.length,
            sha256: createHash('sha256').update(file.content).digest('hex'),
          };
          await tx.expenseDocument.create({ data: { ...document, expenseId: id, storageKey } });
          await this.record(tx, actor, 'expense.document_added', id, undefined, document);
          return tx.expense.findUniqueOrThrow({ where: { id }, select: detailSelect });
        }),
      );
      return await this.toDetail(row, actor);
    } catch (error) {
      // toDetail only reads, so reaching here with a saved row is not expected; check anyway.
      const saved = await this.prisma.expenseDocument.count({ where: { storageKey } });
      if (saved === 0) await this.discardFile(storageKey);
      throw error;
    }
  }

  async removeDocument(id: string, documentId: string, actor: SessionUser): Promise<ExpenseDetail> {
    const { row, storageKey } = await this.prisma.$transaction(async (tx) => {
      await lockOwn(tx, id, actor, EDITABLE_STATUSES);
      const document = await tx.expenseDocument.findFirst({
        where: { id: documentId, expenseId: id },
      });
      if (!document) throw new NotFoundException('Document not found');
      await tx.expenseDocument.delete({ where: { id: documentId } });
      await this.record(tx, actor, 'expense.document_removed', id, {
        fileName: document.fileName,
        sha256: document.sha256,
      });
      return {
        row: await tx.expense.findUniqueOrThrow({ where: { id }, select: detailSelect }),
        storageKey: document.storageKey,
      };
    });
    await this.discardFile(storageKey);
    return this.toDetail(row, actor);
  }

  async documentLink(
    id: string,
    documentId: string,
    viewer: SessionUser,
  ): Promise<{ url: string }> {
    await this.findVisible(id, viewer);
    const document = await this.prisma.expenseDocument.findFirst({
      where: { id: documentId, expenseId: id },
    });
    if (!document) throw new NotFoundException('Document not found');
    const { storageKey, fileName, contentType } = document;
    return { url: await this.storage.link(storageKey, fileName, contentType) };
  }

  /** Drafts are private to their owner, whatever the viewer's role. */
  private async visibleTo(viewer: SessionUser): Promise<Prisma.ExpenseWhereInput> {
    const own = { submitterId: viewer.id };
    const submitted = { status: { not: 'DRAFT' } } as const;
    if (viewer.role === 'ADMIN' || viewer.role === 'FINANCE') return { OR: [own, submitted] };
    if (viewer.role === 'MANAGER') {
      const team = await teamIds(this.prisma, viewer.id);
      // Reviewers keep access even if the employee later moves to another team.
      const reviewed = { approvalSteps: { some: { approverId: viewer.id } } };
      return {
        OR: [own, { ...submitted, submitterId: { in: team } }, { ...submitted, ...reviewed }],
      };
    }
    return own;
  }

  private async findVisible(id: string, viewer: SessionUser): Promise<DetailRow> {
    const row = await this.prisma.expense.findFirst({
      where: { AND: [{ id }, await this.visibleTo(viewer)] },
      select: detailSelect,
    });
    if (!row) throw new NotFoundException('Expense not found');
    return row;
  }

  private async toDetail(row: DetailRow, viewer: SessionUser): Promise<ExpenseDetail> {
    const editable = row.submitterId === viewer.id && EDITABLE_STATUSES.includes(row.status);
    const decisionStep = await this.prisma.approvalStep.findFirst({
      where: { AND: [{ expenseId: row.id }, actionableBy(viewer)] },
      select: { id: true },
    });
    const findings: Finding[] = editable
      ? await this.checks.run(this.prisma, row, viewer.role)
      : row.findings.map(({ relatedExpenseId, ...finding }) => ({
          ...finding,
          relatedExpenseId: relatedExpenseId ?? undefined,
        }));
    const relatedIds = findings.flatMap((finding) => finding.relatedExpenseId ?? []);
    // A duplicate may belong to someone else, so only name it when the viewer may open it.
    const related = relatedIds.length
      ? await this.prisma.expense.findMany({
          where: { AND: [{ id: { in: relatedIds } }, await this.visibleTo(viewer)] },
          select: { id: true, number: true },
        })
      : [];
    return {
      ...toListFields(row),
      invoiceNumber: row.invoiceNumber,
      description: row.description,
      department: row.department,
      documents: row.documents.map(({ id, fileName, contentType, size }) => ({
        id,
        fileName,
        contentType,
        size,
      })),
      findings: findings.map(({ effect, message, relatedExpenseId }) => {
        const match = related.find((expense) => expense.id === relatedExpenseId);
        return {
          effect,
          message,
          related: match ? { id: match.id, number: formatNumber(match.number) } : null,
        };
      }),
      submissionNote: row.submissionNote,
      approvalSteps: row.approvalSteps.map((step) => ({
        id: step.id,
        round: step.round,
        level: step.level,
        status: step.status,
        approver: step.approver?.fullName ?? null,
        group: step.poolRole === 'FINANCE' || step.poolRole === 'ADMIN' ? step.poolRole : null,
        dueAt: step.dueAt?.toISOString() ?? null,
        escalated: step.escalatedAt !== null,
        decidedBy: step.decidedBy?.fullName ?? null,
        decidedAt: step.decidedAt?.toISOString() ?? null,
        comment: step.comment,
      })),
      decisionStepId: decisionStep?.id ?? null,
      budgetImpact: decisionStep
        ? await this.budgets.impact(
            this.prisma,
            row.department?.id ?? null,
            row.expenseDate,
            row.amount,
          )
        : [],
      payment: row.payment ? toPaymentInfo(row.payment) : null,
      matchedInvoice:
        row.invoice && (viewer.role === 'ADMIN' || viewer.role === 'FINANCE')
          ? { id: row.invoice.id, number: formatReference('INV', row.invoice.number) }
          : null,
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
      entityType: 'Expense',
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

/** Locks the row until the transaction ends, so an expense cannot change while being submitted. */
async function lockOwn(
  tx: DbClient,
  id: string,
  actor: SessionUser,
  statuses: readonly DetailRow['status'][],
): Promise<DetailRow> {
  await tx.$queryRaw`SELECT "id" FROM "Expense" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const row = await tx.expense.findFirst({
    where: { id, submitterId: actor.id },
    select: detailSelect,
  });
  if (!row) throw new NotFoundException('Expense not found');
  if (!statuses.includes(row.status)) {
    throw new ConflictException(
      row.status === 'SUBMITTED'
        ? 'This expense is being reviewed. Withdraw it to make changes.'
        : 'This is not possible at the current stage of the expense',
    );
  }
  return row;
}

async function assertCategory(tx: DbClient, id: string): Promise<void> {
  const category = await tx.expenseCategory.findFirst({ where: { id, isActive: true } });
  if (!category) throw new BadRequestException('Choose an active category');
}

function toColumns(input: ExpenseInput) {
  return {
    ...input,
    expenseDate: fromDateText(input.expenseDate),
    invoiceKey: invoiceKey(input.merchant, input.invoiceNumber),
  };
}

function snapshot(row: DetailRow): Prisma.InputJsonObject {
  return {
    number: formatNumber(row.number),
    merchant: row.merchant,
    invoiceNumber: row.invoiceNumber,
    amount: row.amount.toFixed(2),
    expenseDate: toDateText(row.expenseDate),
    category: row.category.name,
    description: row.description,
    documents: row.documents.map((document) => document.sha256),
  };
}
