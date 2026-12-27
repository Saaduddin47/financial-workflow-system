import { BadRequestException, Injectable } from '@nestjs/common';
import {
  APPROVAL_LEVELS,
  type ApprovalItem,
  type ApprovalLevel,
  type ApprovalQuery,
  type ApprovalRule,
  type ApprovalRuleInput,
  type Page,
  type SessionUser,
} from '@finance/shared';
import { AuditService } from '../audit/audit.service.js';
import { listSelect, toListFields } from '../expenses/expense-format.js';
import type { ApprovalRule as RuleRow, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { actionableBy } from './approval-flow.js';

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ApprovalQuery, viewer: SessionUser): Promise<Page<ApprovalItem>> {
    const { view, page, pageSize } = query;
    const waiting = view === 'waiting';
    // A withdrawn expense is a private draft again, so past reviewers no longer see it.
    const where: Prisma.ApprovalStepWhereInput = waiting
      ? actionableBy(viewer)
      : { decidedById: viewer.id, expense: { status: { not: 'DRAFT' } } };
    const [rows, total] = await Promise.all([
      this.prisma.approvalStep.findMany({
        where,
        include: {
          expense: {
            select: { ...listSelect, _count: { select: { documents: true, findings: true } } },
          },
        },
        orderBy: [waiting ? { dueAt: 'asc' } : { decidedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.approvalStep.count({ where }),
    ]);
    const items = rows.map(({ expense: { _count, ...expense }, ...step }) => ({
      stepId: step.id,
      level: step.level,
      status: step.status,
      dueAt: step.dueAt?.toISOString() ?? null,
      escalated: step.escalatedAt !== null,
      decidedAt: step.decidedAt?.toISOString() ?? null,
      expense: {
        ...toListFields(expense),
        documentCount: _count.documents,
        flagCount: _count.findings,
      },
    }));
    return { items, total, page, pageSize };
  }

  async countWaiting(viewer: SessionUser): Promise<{ waiting: number }> {
    return { waiting: await this.prisma.approvalStep.count({ where: actionableBy(viewer) }) };
  }

  async listRules(): Promise<ApprovalRule[]> {
    const rows = await this.prisma.approvalRule.findMany();
    return rows
      .map(toRule)
      .sort((a, b) => APPROVAL_LEVELS.indexOf(a.level) - APPROVAL_LEVELS.indexOf(b.level));
  }

  updateRule(
    level: ApprovalLevel,
    input: ApprovalRuleInput,
    actor: SessionUser,
  ): Promise<ApprovalRule> {
    if (level === 'FINANCE' && (!input.isActive || Number(input.minAmount) > 0)) {
      throw new BadRequestException('Finance approval applies to every expense');
    }
    return this.prisma.$transaction(async (tx) => {
      const before = toRule(await tx.approvalRule.findUniqueOrThrow({ where: { level } }));
      const after = toRule(await tx.approvalRule.update({ where: { level }, data: input }));
      await this.audit.record(tx, {
        actorId: actor.id,
        action: 'approval_rule.updated',
        entityType: 'ApprovalRule',
        entityId: level,
        before: { ...before },
        after: { ...after },
      });
      return after;
    });
  }
}

function toRule({ level, minAmount, dueHours, isActive }: RuleRow): ApprovalRule {
  return { level, minAmount: minAmount.toFixed(2), dueHours, isActive };
}
