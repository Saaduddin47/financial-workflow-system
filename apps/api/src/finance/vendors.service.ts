import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  Page,
  SessionUser,
  Vendor,
  VendorInput,
  VendorListItem,
  VendorQuery,
} from '@finance/shared';
import { AuditService } from '../audit/audit.service.js';
import { withUniqueConflict } from '../common/unique-conflict.js';
import { normalize } from '../expenses/expense-checks.js';
import { Prisma, type Vendor as VendorRow } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const CONFLICTS = {
  nameKey: 'A vendor with this name already exists',
  taxId: 'Another vendor already has this GSTIN',
};

@Injectable()
export class VendorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list({ search, page, pageSize }: VendorQuery): Promise<Page<VendorListItem>> {
    const where: Prisma.VendorWhereInput = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { taxId: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.vendor.findMany({
        where,
        include: { _count: { select: { invoices: true } } },
        orderBy: { name: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.vendor.count({ where }),
    ]);
    const unpaid = await this.prisma.invoice.groupBy({
      by: ['vendorId'],
      where: {
        vendorId: { in: rows.map((row) => row.id) },
        payment: { status: { not: 'PAID' } },
      },
      _sum: { amount: true },
    });
    const items = rows.map((row) => ({
      ...toVendor(row),
      invoiceCount: row._count.invoices,
      unpaidTotal: (
        unpaid.find((group) => group.vendorId === row.id)?._sum.amount ?? new Prisma.Decimal(0)
      ).toFixed(2),
    }));
    return { items, total, page, pageSize };
  }

  /** Every open vendor, for choosing one on a form. */
  options(): Promise<{ id: string; name: string }[]> {
    return this.prisma.vendor.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  create(input: VendorInput, actor: SessionUser): Promise<Vendor> {
    return withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        const vendor = toVendor(
          await tx.vendor.create({ data: { ...input, nameKey: normalize(input.name) } }),
        );
        await this.audit.record(tx, {
          actorId: actor.id,
          action: 'vendor.created',
          entityType: 'Vendor',
          entityId: vendor.id,
          after: { ...vendor },
        });
        return vendor;
      }),
    );
  }

  update(id: string, input: VendorInput, actor: SessionUser): Promise<Vendor> {
    return withUniqueConflict(CONFLICTS, () =>
      this.prisma.$transaction(async (tx) => {
        const before = await tx.vendor.findUnique({ where: { id } });
        if (!before) throw new NotFoundException('Vendor not found');
        const vendor = toVendor(
          await tx.vendor.update({
            where: { id },
            data: { ...input, nameKey: normalize(input.name) },
          }),
        );
        await this.audit.record(tx, {
          actorId: actor.id,
          action: 'vendor.updated',
          entityType: 'Vendor',
          entityId: id,
          before: { ...toVendor(before) },
          after: { ...vendor },
        });
        return vendor;
      }),
    );
  }
}

function toVendor({ id, name, taxId, email, phone, isActive }: VendorRow): Vendor {
  return { id, name, taxId, email, phone, isActive };
}
