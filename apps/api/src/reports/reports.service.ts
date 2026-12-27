import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import {
  companyToday,
  type Dashboard,
  periodStart,
  type Report,
  REPORT_PREVIEW_ROWS,
  type ReportExport,
  type ReportQuery,
  type ReportType,
  type SessionUser,
  shiftPeriod,
} from '@finance/shared';
import { AuditService } from '../audit/audit.service.js';
import { fromDateText, toDateText } from '../common/reference.js';
import { Prisma } from '../generated/prisma/client.js';
import { teamIds } from '../people/employees.service.js';
import { visibleDepartments } from '../people/visible-departments.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toSpreadsheet } from './excel.js';
import { MAX_PDF_ROWS, toPdf } from './pdf.js';
import { addTotals, MAX_REPORT_ROWS, REPORTS } from './report-data.js';

const CONTENT_TYPES = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async preview(type: ReportType, query: ReportQuery, viewer: SessionUser): Promise<Report> {
    const report = await this.build(type, query, viewer);
    return { ...report, rows: report.rows.slice(0, REPORT_PREVIEW_ROWS) };
  }

  /** Exports leave the system, so each one is written to the audit log. */
  async export(type: ReportType, { format, ...query }: ReportExport, viewer: SessionUser) {
    const report = await this.build(type, query, viewer);
    if (format === 'pdf' && report.rowCount > MAX_PDF_ROWS) {
      throw new BadRequestException(
        `A PDF can hold ${MAX_PDF_ROWS} rows. Choose a shorter period, or export to Excel.`,
      );
    }
    const content =
      format === 'pdf' ? await toPdf(report, viewer.fullName) : await toSpreadsheet(report);
    await this.audit.record(this.prisma, {
      actorId: viewer.id,
      action: 'report.exported',
      entityType: 'Report',
      after: {
        report: report.title,
        from: report.from,
        to: report.to,
        department: report.department,
        format,
        rows: report.rowCount,
      },
    });
    return {
      content,
      contentType: CONTENT_TYPES[format],
      fileName: `${type}-${report.from}-to-${report.to}.${format}`,
    };
  }

  async dashboard(viewer: SessionUser): Promise<Dashboard> {
    const today = companyToday();
    const month = periodStart(today, 'MONTH');
    const firstMonth = shiftPeriod(month, 'MONTH', -11);
    const year = fromDateText(periodStart(today, 'YEAR'));
    const nextYear = fromDateText(shiftPeriod(today, 'YEAR', 1));
    const departments = await this.departmentsFor(viewer);
    const inScope = Prisma.sql`"departmentId" = ANY(${departments.map(({ id }) => id)}::uuid[])`;
    const thisYear = Prisma.sql`${inScope} AND "stage" <> 'REVIEW'
      AND "spentOn" >= ${year}::date AND "spentOn" < ${nextYear}::date`;

    interface Group {
      name: string | null;
      amount: Prisma.Decimal;
    }
    const [monthly, waiting, byDepartment, byCategory] = await Promise.all([
      this.prisma.$queryRaw<{ month: Date; kind: string; amount: Prisma.Decimal }[]>`
        SELECT date_trunc('month', "spentOn"::timestamp)::date AS "month", "kind",
          SUM("amount") AS "amount"
        FROM "DepartmentSpending"
        WHERE ${inScope} AND "stage" <> 'REVIEW' AND "spentOn" >= ${fromDateText(firstMonth)}::date
        GROUP BY 1, 2`,
      this.prisma.$queryRaw<{ inReview: Prisma.Decimal; approved: Prisma.Decimal }[]>`
        SELECT COALESCE(SUM("amount") FILTER (WHERE "stage" = 'REVIEW'), 0) AS "inReview",
          COALESCE(SUM("amount") FILTER (WHERE "stage" = 'APPROVED'), 0) AS "approved"
        FROM "DepartmentSpending" WHERE ${inScope}`,
      this.prisma.$queryRaw<Group[]>`
        SELECT d."name", SUM(s."amount") AS "amount"
        FROM "DepartmentSpending" s JOIN "Department" d ON d."id" = s."departmentId"
        WHERE ${thisYear} GROUP BY d."id", d."name" ORDER BY 2 DESC LIMIT 6`,
      this.prisma.$queryRaw<Group[]>`
        SELECT c."name", SUM(s."amount") AS "amount"
        FROM "DepartmentSpending" s LEFT JOIN "ExpenseCategory" c ON c."id" = s."categoryId"
        WHERE ${thisYear} GROUP BY c."name" ORDER BY 2 DESC LIMIT 6`,
    ]);

    const spent = (start: string, kind?: string) =>
      monthly
        .filter((row) => toDateText(row.month) === start && (!kind || row.kind === kind))
        .reduce((sum, row) => sum.add(row.amount), new Prisma.Decimal(0))
        .toFixed(2);
    const named = (rows: Group[]) =>
      rows.map(({ name, amount }) => ({
        name: name ?? 'Vendor invoices',
        amount: amount.toFixed(2),
      }));
    return {
      thisMonth: spent(month),
      lastMonth: spent(shiftPeriod(month, 'MONTH', -1)),
      inReview: (waiting[0]?.inReview ?? new Prisma.Decimal(0)).toFixed(2),
      approvedUnpaid: (waiting[0]?.approved ?? new Prisma.Decimal(0)).toFixed(2),
      months: Array.from({ length: 12 }, (_, index) => {
        const start = shiftPeriod(firstMonth, 'MONTH', index);
        return {
          start,
          expenses: spent(start, 'EXPENSE'),
          invoices: spent(start, 'INVOICE'),
        };
      }),
      departments: named(byDepartment),
      categories: named(byCategory),
    };
  }

  private async build(type: ReportType, query: ReportQuery, viewer: SessionUser): Promise<Report> {
    if (type === 'invoices' && viewer.role === 'MANAGER') throw new ForbiddenException();
    const definition = REPORTS[type];
    const { from, to, departmentId } = query;
    const visible = await this.departmentsFor(viewer);
    const departments = departmentId ? visible.filter(({ id }) => id === departmentId) : visible;
    if (departmentId && departments.length === 0) {
      throw new BadRequestException('Choose one of your departments');
    }
    const end = fromDateText(to);
    end.setUTCDate(end.getUTCDate() + 1);
    const rows = await definition.load(this.prisma, {
      start: fromDateText(from),
      end,
      departmentIds: departments.map(({ id }) => id),
      employeeIds:
        viewer.role === 'MANAGER' ? [viewer.id, ...(await teamIds(this.prisma, viewer.id))] : null,
      oneDepartment: departmentId !== undefined,
    });
    if (rows.length > MAX_REPORT_ROWS) {
      throw new BadRequestException('This report is too long. Choose a shorter period.');
    }
    return {
      type,
      title: definition.title,
      description: definition.description,
      from,
      to,
      department: departmentId ? (departments[0]?.name ?? null) : null,
      columns: definition.columns,
      rows,
      totals: addTotals(definition, rows),
      rowCount: rows.length,
    };
  }

  private async departmentsFor(viewer: SessionUser): Promise<{ id: string; name: string }[]> {
    return this.prisma.department.findMany({
      where: await visibleDepartments(this.prisma, viewer),
      select: { id: true, name: true },
    });
  }
}
