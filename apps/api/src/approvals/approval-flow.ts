import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  APPROVAL_LEVELS,
  type DecisionInput,
  formatMoney,
  REPORTING_MANAGER_ROLES,
  type SessionUser,
} from '@finance/shared';
import { AuditService } from '../audit/audit.service.js';
import { BudgetTracker } from '../budgets/budget-tracker.js';
import { formatNumber } from '../expenses/expense-format.js';
import type { ApprovalStepStatus, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { type DbClient, PrismaService } from '../prisma/prisma.service.js';

const HOUR_MS = 3_600_000;

const expenseSelect = {
  id: true,
  number: true,
  merchant: true,
  amount: true,
  expenseDate: true,
  departmentId: true,
  submitterId: true,
  submitter: { select: { fullName: true } },
} satisfies Prisma.ExpenseSelect;

type FlowExpense = Prisma.ExpenseGetPayload<{ select: typeof expenseSelect }>;

/** One person, or everyone with a role. */
type Assignee =
  { approverId: string; poolRole: null } | { approverId: null; poolRole: 'FINANCE' | 'ADMIN' };

const OUTCOMES: Record<DecisionInput['decision'], ApprovalStepStatus> = {
  APPROVE: 'APPROVED',
  REJECT: 'REJECTED',
  REQUEST_INFO: 'INFO_REQUESTED',
};

/**
 * Steps the viewer may decide right now. Every read and every decision uses this one definition:
 * nobody reviews their own expense, and nobody decides twice in the same round.
 */
export function actionableBy(viewer: SessionUser): Prisma.ApprovalStepWhereInput {
  const assigned: Prisma.ApprovalStepWhereInput[] = [{ poolRole: viewer.role }];
  if (REPORTING_MANAGER_ROLES.includes(viewer.role)) assigned.push({ approverId: viewer.id });
  // Administrators can step in once finance has missed its deadline.
  if (viewer.role === 'ADMIN') {
    assigned.push({ poolRole: 'FINANCE', escalatedAt: { not: null } });
  }
  return {
    status: 'PENDING',
    superseded: false,
    OR: assigned,
    expense: {
      status: 'SUBMITTED',
      submitterId: { not: viewer.id },
      approvalSteps: { none: { decidedById: viewer.id, superseded: false } },
    },
  };
}

/** Moves a submitted expense through its reviewers. Callers hold the lock on the expense row. */
@Injectable()
export class ApprovalFlow {
  private readonly logger = new Logger(ApprovalFlow.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly budgets: BudgetTracker,
  ) {}

  /** Plans the steps for a new round and opens the first one. */
  async start(tx: DbClient, expenseId: string): Promise<void> {
    await this.cancel(tx, expenseId);
    const expense = await tx.expense.findUniqueOrThrow({
      where: { id: expenseId },
      select: expenseSelect,
    });
    const rules = await tx.approvalRule.findMany({ where: { isActive: true } });
    const applies = new Set(
      rules.filter((rule) => expense.amount.gte(rule.minAmount)).map((rule) => rule.level),
    );
    const last = await tx.approvalStep.aggregate({
      where: { expenseId },
      _max: { round: true },
    });

    const managers = await managersAbove(tx, expense.submitterId);
    const line = { MANAGER: managers[0], SENIOR_MANAGER: managers[1] };
    // Each step given to administrators needs a different one, because nobody decides twice.
    const inLine = [line.MANAGER, line.SENIOR_MANAGER].filter((id) => id !== undefined);
    let spareAdmins = await tx.user.count({
      where: { role: 'ADMIN', isActive: true, id: { notIn: [expense.submitterId, ...inLine] } },
    });
    const useAdmin = (): Assignee | null =>
      spareAdmins-- > 0 ? { approverId: null, poolRole: 'ADMIN' } : null;

    const steps: (Assignee & { level: (typeof APPROVAL_LEVELS)[number] })[] = [];
    for (const level of APPROVAL_LEVELS) {
      if (!applies.has(level)) continue;
      let assignee: Assignee | null;
      if (level === 'FINANCE') {
        const others = await tx.user.count({
          where: { role: 'FINANCE', isActive: true, id: { not: expense.submitterId } },
        });
        assignee = others > 0 ? { approverId: null, poolRole: 'FINANCE' } : useAdmin();
      } else {
        const approverId = line[level];
        assignee = approverId ? { approverId, poolRole: null } : useAdmin();
      }
      if (assignee) steps.push({ level, ...assignee });
    }
    if (steps.at(-1)?.level !== 'FINANCE') {
      throw new ConflictException(
        'Nobody can give the final approval yet. Ask an administrator to add a finance user.',
      );
    }

    await tx.approvalStep.createMany({
      data: steps.map((step, position) => ({
        ...step,
        expenseId,
        position,
        round: (last._max.round ?? 0) + 1,
      })),
    });
    await this.openNext(tx, expense);
  }

  /** Ends the current round, keeping it as history. */
  async cancel(tx: DbClient, expenseId: string): Promise<void> {
    await tx.approvalStep.updateMany({
      where: { expenseId, status: { in: ['WAITING', 'PENDING'] } },
      data: { status: 'CANCELLED' },
    });
    await tx.approvalStep.updateMany({
      where: { expenseId, superseded: false },
      data: { superseded: true },
    });
    await this.notifications.resolveApprovals(tx, expenseId);
  }

  async decide(stepId: string, input: DecisionInput, actor: SessionUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const known = await tx.approvalStep.findUnique({ where: { id: stepId } });
      if (!known) throw new NotFoundException('Approval not found');
      await lockExpense(tx, known.expenseId);
      const step = await tx.approvalStep.findFirst({
        where: { AND: [{ id: stepId }, actionableBy(actor)] },
        include: { expense: { select: expenseSelect } },
      });
      if (!step) throw new ConflictException('This is no longer waiting for your decision');

      const { expense } = step;
      const { decision, comment } = input;
      await tx.approvalStep.update({
        where: { id: stepId },
        data: {
          status: OUTCOMES[decision],
          decidedById: actor.id,
          decidedAt: new Date(),
          comment,
        },
      });
      await this.audit.record(tx, {
        actorId: actor.id,
        action: `expense.step_${OUTCOMES[decision].toLowerCase()}`,
        entityType: 'Expense',
        entityId: expense.id,
        after: { level: step.level, round: step.round, comment },
      });
      await this.notifications.resolveApprovals(tx, expense.id);

      if (decision === 'APPROVE') {
        await this.openNext(tx, expense);
        return;
      }
      await tx.approvalStep.updateMany({
        where: { expenseId: expense.id, status: 'WAITING' },
        data: { status: 'CANCELLED' },
      });
      const rejected = decision === 'REJECT';
      await tx.expense.update({
        where: { id: expense.id },
        data: { status: rejected ? 'REJECTED' : 'INFO_REQUESTED' },
      });
      await this.notifications.send(tx, [expense.submitterId], {
        type: rejected ? 'EXPENSE_REJECTED' : 'INFO_REQUESTED',
        title: rejected
          ? `${formatNumber(expense.number)} was rejected`
          : `${formatNumber(expense.number)} needs more information`,
        body: `${actor.fullName}: ${comment}`,
        expenseId: expense.id,
      });
    });
  }

  /** Hands overdue steps to someone more senior. Safe to run in several workers at once. */
  async escalateOverdue(now = new Date()): Promise<number> {
    const overdue: Prisma.ApprovalStepWhereInput = {
      status: 'PENDING',
      superseded: false,
      dueAt: { lt: now },
      OR: [{ approverId: { not: null } }, { poolRole: 'FINANCE', escalatedAt: null }],
    };
    const candidates = await this.prisma.approvalStep.findMany({
      where: overdue,
      select: { id: true, expenseId: true },
      orderBy: { dueAt: 'asc' },
      take: 100,
    });
    let escalated = 0;
    for (const { id, expenseId } of candidates) {
      try {
        const moved = await this.prisma.$transaction((tx) =>
          this.escalate(tx, expenseId, { AND: [{ id }, overdue] }, now),
        );
        if (moved) escalated += 1;
      } catch (error) {
        // One bad record must not stop the others.
        this.logger.error(`Could not escalate approval step ${id}`, error);
      }
    }
    return escalated;
  }

  private async escalate(
    tx: DbClient,
    expenseId: string,
    where: Prisma.ApprovalStepWhereInput,
    now: Date,
  ): Promise<boolean> {
    await lockExpense(tx, expenseId);
    // Read again under the lock, because it may have been decided a moment ago.
    const step = await tx.approvalStep.findFirst({
      where,
      include: { expense: { select: expenseSelect } },
    });
    if (!step) return false;

    const dueAt = await this.deadline(tx, step.level, now);
    const next: Assignee | null = step.approverId
      ? await this.findSenior(tx, step.expense, step.approverId)
      : { approverId: null, poolRole: 'FINANCE' };
    if (!next) {
      // Nobody else can take over, so the same person gets more time.
      await tx.approvalStep.update({ where: { id: step.id }, data: { dueAt } });
      return false;
    }
    await tx.approvalStep.update({
      where: { id: step.id },
      data: { ...next, dueAt, escalatedAt: now },
    });
    await this.audit.record(tx, {
      actorId: null,
      action: 'expense.step_escalated',
      entityType: 'Expense',
      entityId: expenseId,
      before: { approverId: step.approverId, poolRole: step.poolRole },
      after: { level: step.level, ...next },
    });
    await this.notifications.resolveApprovals(tx, expenseId);
    await this.askToDecide(tx, step.expense, next, true);
    return true;
  }

  /** Opens the next waiting step, or approves the expense when none are left. */
  private async openNext(tx: DbClient, expense: FlowExpense): Promise<void> {
    for (;;) {
      const step = await tx.approvalStep.findFirst({
        where: { expenseId: expense.id, status: 'WAITING', superseded: false },
        orderBy: { position: 'asc' },
      });
      if (!step) {
        await tx.expense.update({ where: { id: expense.id }, data: { status: 'APPROVED' } });
        await tx.payment.create({ data: { expenseId: expense.id, amount: expense.amount } });
        if (expense.departmentId) {
          await this.budgets.update(tx, expense.departmentId, expense.expenseDate);
        }
        await this.notifications.send(tx, [expense.submitterId], {
          type: 'EXPENSE_APPROVED',
          title: `${formatNumber(expense.number)} was approved`,
          body: summarize(expense),
          expenseId: expense.id,
        });
        return;
      }

      let assignee: Assignee | null = step.approverId
        ? { approverId: step.approverId, poolRole: null }
        : { approverId: null, poolRole: step.poolRole === 'FINANCE' ? 'FINANCE' : 'ADMIN' };
      if (step.approverId) {
        const decided = await tx.approvalStep.count({
          where: { expenseId: expense.id, superseded: false, decidedById: step.approverId },
        });
        const available = await tx.user.count({
          where: {
            id: step.approverId,
            isActive: true,
            role: { in: [...REPORTING_MANAGER_ROLES] },
          },
        });
        if (decided > 0) assignee = null;
        else if (available === 0) {
          assignee = await this.findSenior(tx, expense, step.approverId);
        }
      }
      if (!assignee) {
        // The senior already decided an escalated step, or there is no one left to ask.
        await tx.approvalStep.update({ where: { id: step.id }, data: { status: 'SKIPPED' } });
        continue;
      }

      await tx.approvalStep.update({
        where: { id: step.id },
        data: {
          ...assignee,
          status: 'PENDING',
          dueAt: await this.deadline(tx, step.level, new Date()),
        },
      });
      await this.askToDecide(tx, expense, assignee, false);
      return;
    }
  }

  /** The next available manager up the line, then administrators. */
  private async findSenior(
    tx: DbClient,
    expense: FlowExpense,
    approverId: string,
  ): Promise<Assignee | null> {
    const decided = await tx.approvalStep.findMany({
      where: { expenseId: expense.id, superseded: false, decidedById: { not: null } },
      select: { decidedById: true },
    });
    const excluded = [
      approverId,
      expense.submitterId,
      ...decided.flatMap((step) => step.decidedById ?? []),
    ];
    const senior = (await managersAbove(tx, approverId)).find((id) => !excluded.includes(id));
    if (senior) return { approverId: senior, poolRole: null };
    const admins = await tx.user.count({
      where: { role: 'ADMIN', isActive: true, id: { notIn: excluded } },
    });
    return admins > 0 ? { approverId: null, poolRole: 'ADMIN' } : null;
  }

  private async deadline(
    tx: DbClient,
    level: (typeof APPROVAL_LEVELS)[number],
    from: Date,
  ): Promise<Date> {
    const rule = await tx.approvalRule.findUniqueOrThrow({ where: { level } });
    return new Date(from.getTime() + rule.dueHours * HOUR_MS);
  }

  private async askToDecide(
    tx: DbClient,
    expense: FlowExpense,
    assignee: Assignee,
    escalated: boolean,
  ): Promise<void> {
    let userIds: string[];
    if (assignee.approverId) {
      userIds = [assignee.approverId];
    } else {
      // An overdue finance step is opened to administrators as well.
      const roles: ('FINANCE' | 'ADMIN')[] =
        assignee.poolRole === 'FINANCE' && !escalated ? ['FINANCE'] : ['ADMIN'];
      const users = await tx.user.findMany({
        where: { role: { in: roles }, isActive: true, id: { not: expense.submitterId } },
        select: { id: true },
      });
      userIds = users.map((user) => user.id);
    }
    const number = formatNumber(expense.number);
    await this.notifications.send(tx, userIds, {
      type: 'APPROVAL_NEEDED',
      title: escalated ? `${number} is overdue and now needs you` : `${number} needs your approval`,
      body: `${expense.submitter.fullName}: ${summarize(expense)}`,
      expenseId: expense.id,
    });
  }
}

function summarize(expense: FlowExpense): string {
  return `${formatMoney(expense.amount.toFixed(2))} at ${expense.merchant}`;
}

async function lockExpense(tx: DbClient, id: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Expense" WHERE "id" = ${id}::uuid FOR UPDATE`;
}

/** Active managers above someone, nearest first. */
async function managersAbove(tx: DbClient, userId: string): Promise<string[]> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE line AS (
      SELECT "managerId" AS "id", 1 AS "depth" FROM "User" WHERE "id" = ${userId}::uuid
      UNION ALL
      SELECT u."managerId", l."depth" + 1
      FROM "User" u JOIN line l ON u."id" = l."id"
      WHERE l."depth" < 50
    )
    SELECT u."id" FROM line l JOIN "User" u ON u."id" = l."id"
    WHERE u."isActive" AND u."role" IN ('MANAGER', 'ADMIN')
    ORDER BY l."depth"`;
  return rows.map((row) => row.id);
}
