import { z } from 'zod';
import { periodStart } from './periods.js';
import { companyToday } from './expenses.js';

export const REPORT_TYPES = [
  'employees',
  'departments',
  'invoices',
  'reimbursements',
  'budgets',
] as const;
export const REPORT_FORMATS = ['pdf', 'xlsx'] as const;

/** Rows shown on screen. An export contains all of them. */
export const REPORT_PREVIEW_ROWS = 100;

const reportDateSchema = z.iso
  .date('Enter a valid date')
  .refine((date) => date >= '2000-01-01' && date < '2100-01-01', 'Enter a valid date');

const MAX_DAYS = 5 * 366;
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

const reportFields = z.object({
  /** Both days are included. */
  from: reportDateSchema.default(() => periodStart(companyToday(), 'MONTH')),
  to: reportDateSchema.default(() => companyToday()),
  departmentId: z.uuid().optional(),
});

const inOrder = ({ from, to }: { from: string; to: string }) => from <= to;
const notTooLong = ({ from, to }: { from: string; to: string }) =>
  daysBetween(from, to) <= MAX_DAYS;
const ORDER = { path: ['to'], message: 'The end cannot be before the start' };
const LENGTH = { path: ['to'], message: 'Choose at most five years' };

export const reportQuerySchema = reportFields.refine(inOrder, ORDER).refine(notTooLong, LENGTH);
export const reportExportSchema = reportFields
  .extend({ format: z.enum(REPORT_FORMATS) })
  .refine(inOrder, ORDER)
  .refine(notTooLong, LENGTH);

export type ReportType = (typeof REPORT_TYPES)[number];
export type ReportFormat = (typeof REPORT_FORMATS)[number];
export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ReportExport = z.infer<typeof reportExportSchema>;

/** Money travels as text such as "1250.00", dates as "2026-12-27" and percentages as whole numbers. */
export type ReportCell = string | number | null;

export interface ReportColumn {
  label: string;
  type: 'text' | 'number' | 'money' | 'percent' | 'date';
}

/** One definition feeds the screen, the PDF and the spreadsheet, so they always agree. */
export interface Report {
  type: ReportType;
  title: string;
  /** Says what the dates refer to. */
  description: string;
  from: string;
  to: string;
  department: string | null;
  columns: ReportColumn[];
  rows: ReportCell[][];
  /** Lines up with the columns. Null when adding the rows together would mean nothing. */
  totals: ReportCell[] | null;
  rowCount: number;
}

export interface Dashboard {
  /** Approved or paid, by the date of the expense or invoice. */
  thisMonth: string;
  lastMonth: string;
  inReview: string;
  approvedUnpaid: string;
  /** Twelve months, ending with this one. */
  months: { start: string; expenses: string; invoices: string }[];
  /** For this calendar year, largest first. */
  departments: { name: string; amount: string }[];
  categories: { name: string; amount: string }[];
}
