import { Injectable } from '@nestjs/common';
import { companyToday } from '@finance/shared';
import { formatReference } from '../common/reference.js';
import { Prisma, type Role } from '../generated/prisma/client.js';
import type { DbClient } from '../prisma/prisma.service.js';
import { evaluateRules, type Finding, periodRange } from './policy-rules.js';

export interface CheckedExpense {
  id: string;
  submitterId: string;
  categoryId: string;
  merchant: string;
  invoiceKey: string | null;
  amount: Prisma.Decimal;
  expenseDate: Date;
  documents: { sha256: string }[];
}

/** Compares names and invoice numbers without case, spaces or punctuation. */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function invoiceKey(merchant: string, invoiceNumber: string | null): string | null {
  const number = normalize(invoiceNumber ?? '');
  return number ? `${normalize(merchant)}|${number}` : null;
}

@Injectable()
export class ExpenseChecks {
  /** Runs every policy and duplicate check. Drafts never count against other expenses. */
  async run(db: DbClient, expense: CheckedExpense, role: Role): Promise<Finding[]> {
    return [
      ...(await this.checkPolicies(db, expense, role)),
      ...(await this.findDuplicates(db, expense)),
      ...(await this.findVendorInvoices(db, expense)),
    ];
  }

  private async checkPolicies(
    db: DbClient,
    expense: CheckedExpense,
    role: Role,
  ): Promise<Finding[]> {
    const rules = await db.policyRule.findMany({
      where: {
        isActive: true,
        AND: [
          { OR: [{ categoryId: null }, { categoryId: expense.categoryId }] },
          { OR: [{ role: null }, { role }] },
        ],
      },
      orderBy: [{ effect: 'asc' }, { name: 'asc' }],
    });

    const spentByRule = new Map<string, Prisma.Decimal>();
    for (const rule of rules) {
      if (rule.type !== 'PERIOD_LIMIT' || !rule.period) continue;
      const { start, end } = periodRange(expense.expenseDate, rule.period);
      const { _sum } = await db.expense.aggregate({
        where: {
          id: { not: expense.id },
          submitterId: expense.submitterId,
          status: { notIn: ['DRAFT', 'REJECTED'] },
          categoryId: rule.categoryId ?? undefined,
          expenseDate: { gte: start, lt: end },
        },
        _sum: { amount: true },
      });
      spentByRule.set(rule.id, _sum.amount ?? new Prisma.Decimal(0));
    }

    return evaluateRules(rules, {
      amount: expense.amount,
      expenseDate: expense.expenseDate,
      today: new Date(`${companyToday()}T00:00:00Z`),
      documentCount: expense.documents.length,
      spentByRule,
    });
  }

  /** Catches bills that the company also received directly from the vendor. */
  private async findVendorInvoices(db: DbClient, expense: CheckedExpense): Promise<Finding[]> {
    const [merchantKey, numberKey] = expense.invoiceKey?.split('|') ?? [];
    if (!numberKey) return [];
    const invoices = await db.invoice.findMany({
      where: {
        numberKey,
        status: { not: 'REJECTED' },
        OR: [{ vendor: { nameKey: merchantKey } }, { amount: expense.amount }],
      },
      include: { payment: true },
      orderBy: { number: 'asc' },
    });
    if (invoices.some(({ payment }) => payment && payment.status !== 'READY')) {
      return [{ effect: 'BLOCK', message: 'The company is already paying this invoice directly' }];
    }
    return invoices.slice(0, 1).map(({ number }) => ({
      effect: 'FLAG',
      message: `The company also received this invoice directly (${formatReference('INV', number)}), so check that it is not paid twice`,
    }));
  }

  private async findDuplicates(db: DbClient, expense: CheckedExpense): Promise<Finding[]> {
    const others = { id: { not: expense.id }, status: { not: 'DRAFT' } } as const;
    const findings: Finding[] = [];
    const reported = new Set<string>();
    const report = (effect: Finding['effect'], message: string, relatedExpenseId: string) => {
      if (reported.has(relatedExpenseId)) return;
      reported.add(relatedExpenseId);
      findings.push({ effect, message, relatedExpenseId });
    };

    if (expense.invoiceKey) {
      const matches = await db.expense.findMany({
        where: { ...others, invoiceKey: expense.invoiceKey },
        orderBy: { number: 'asc' },
      });
      const active = matches.find((match) => match.status !== 'REJECTED');
      const rejected = matches[0];
      if (active) {
        report('BLOCK', 'This invoice from this merchant has already been submitted', active.id);
      } else if (rejected) {
        report('FLAG', 'An expense for this invoice was rejected before', rejected.id);
      }
    }

    // One receipt can cover several expenses, such as a hotel stay with meals, so only flag it.
    const sameFile = await db.expense.findFirst({
      where: {
        ...others,
        documents: { some: { sha256: { in: expense.documents.map((file) => file.sha256) } } },
      },
      orderBy: { number: 'asc' },
    });
    if (sameFile) {
      report('FLAG', 'The same document is attached to another submitted expense', sameFile.id);
    }

    const sameDetails = await db.expense.findMany({
      where: {
        ...others,
        submitterId: expense.submitterId,
        amount: expense.amount,
        expenseDate: expense.expenseDate,
      },
      orderBy: { number: 'asc' },
    });
    const merchant = normalize(expense.merchant);
    const similar = sameDetails.find((other) => normalize(other.merchant) === merchant);
    if (similar) {
      report('FLAG', 'Same merchant, date and amount as another submitted expense', similar.id);
    }
    return findings;
  }
}
