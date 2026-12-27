import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CategoryInput,
  ExpenseCategory,
  PolicyRule,
  PolicyRuleInput,
  SessionUser,
} from '@finance/shared';
import { AuditService } from '../audit/audit.service.js';
import { withUniqueConflict } from '../common/unique-conflict.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type DbClient, PrismaService } from '../prisma/prisma.service.js';

const categorySelect = {
  id: true,
  name: true,
  isActive: true,
} satisfies Prisma.ExpenseCategorySelect;

const ruleSelect = {
  id: true,
  name: true,
  type: true,
  effect: true,
  category: { select: { id: true, name: true } },
  role: true,
  amount: true,
  period: true,
  days: true,
  isActive: true,
} satisfies Prisma.PolicyRuleSelect;

type RuleRow = Prisma.PolicyRuleGetPayload<{ select: typeof ruleSelect }>;

const CONFLICTS = { name: 'This category name is already used' };

/** Expense categories and the rules that apply to them. */
@Injectable()
export class PoliciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  listCategories(): Promise<ExpenseCategory[]> {
    return this.prisma.expenseCategory.findMany({
      select: categorySelect,
      orderBy: { name: 'asc' },
    });
  }

  createCategory(input: CategoryInput, actor: SessionUser): Promise<ExpenseCategory> {
    return withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        const category = await tx.expenseCategory.create({ data: input, select: categorySelect });
        await this.record(tx, actor, 'category.created', 'ExpenseCategory', undefined, category);
        return category;
      }),
    );
  }

  updateCategory(id: string, input: CategoryInput, actor: SessionUser): Promise<ExpenseCategory> {
    return withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        const before = await tx.expenseCategory.findUnique({
          where: { id },
          select: categorySelect,
        });
        if (!before) throw new NotFoundException('Category not found');
        const category = await tx.expenseCategory.update({
          where: { id },
          data: input,
          select: categorySelect,
        });
        await this.record(tx, actor, 'category.updated', 'ExpenseCategory', before, category);
        return category;
      }),
    );
  }

  async listRules(): Promise<PolicyRule[]> {
    const rows = await this.prisma.policyRule.findMany({
      select: ruleSelect,
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toRule);
  }

  createRule(input: PolicyRuleInput, actor: SessionUser): Promise<PolicyRule> {
    return this.prisma.$transaction(async (tx) => {
      await assertCategoryExists(tx, input.categoryId);
      const rule = toRule(
        await tx.policyRule.create({ data: toRuleColumns(input), select: ruleSelect }),
      );
      await this.record(tx, actor, 'policy.created', 'PolicyRule', undefined, rule);
      return rule;
    });
  }

  updateRule(id: string, input: PolicyRuleInput, actor: SessionUser): Promise<PolicyRule> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.policyRule.findUnique({ where: { id }, select: ruleSelect });
      if (!before) throw new NotFoundException('Policy not found');
      await assertCategoryExists(tx, input.categoryId);
      const rule = toRule(
        await tx.policyRule.update({
          where: { id },
          data: toRuleColumns(input),
          select: ruleSelect,
        }),
      );
      await this.record(tx, actor, 'policy.updated', 'PolicyRule', toRule(before), rule);
      return rule;
    });
  }

  private record(
    tx: DbClient,
    actor: SessionUser,
    action: string,
    entityType: string,
    before: ExpenseCategory | PolicyRule | undefined,
    after: ExpenseCategory | PolicyRule,
  ): Promise<void> {
    return this.audit.record(tx, {
      actorId: actor.id,
      action,
      entityType,
      entityId: after.id,
      before: before && { ...before },
      after: { ...after },
    });
  }
}

/** Clears settings left over from another rule type. */
function toRuleColumns(input: PolicyRuleInput) {
  return { amount: null, period: null, days: null, ...input };
}

function toRule(row: RuleRow): PolicyRule {
  return { ...row, amount: row.amount?.toFixed(2) ?? null };
}

async function assertCategoryExists(tx: DbClient, id: string | null): Promise<void> {
  if (id && !(await tx.expenseCategory.findUnique({ where: { id } }))) {
    throw new BadRequestException('Choose an existing category');
  }
}
