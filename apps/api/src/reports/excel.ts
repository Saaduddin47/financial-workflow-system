import type { Report, ReportCell, ReportColumn } from '@finance/shared';
import writeExcelFile, { type Cell } from 'write-excel-file/node';
import { fromDateText } from '../common/reference.js';
import { describeRange } from './pdf.js';

const FORMATS = { money: '#,##0.00', number: '#,##0', percent: '0%', date: 'dd mmm yyyy' };
const WIDTHS = { text: 24, money: 18, number: 11, percent: 10, date: 14 };
const HEADER_ROWS = 4;

/** Amounts, dates and percentages stay real values, so they can be sorted and added up. */
export async function toSpreadsheet(report: Report): Promise<Buffer> {
  const { columns, rows, totals } = report;
  const data: Cell[][] = [
    [{ value: report.title, fontWeight: 'bold', fontSize: 16 }],
    [{ value: describeRange(report) }],
    [],
    columns.map(({ label, type }) => ({
      value: label,
      fontWeight: 'bold',
      textColor: '#FFFFFF',
      backgroundColor: '#08706F',
      align: type === 'text' ? 'left' : 'right',
    })),
    ...rows.map((row) => toCells(columns, row)),
  ];
  if (totals) {
    data.push(
      toCells(columns, totals).map((cell) =>
        cell && typeof cell === 'object' && 'value' in cell
          ? { ...cell, fontWeight: 'bold', topBorderStyle: 'thin' }
          : cell,
      ),
    );
  }
  return writeExcelFile(data, {
    sheet: report.title,
    columns: columns.map(({ type }) => ({ width: WIDTHS[type] })),
    stickyRowsCount: HEADER_ROWS,
  }).toBuffer();
}

const toCells = (columns: ReportColumn[], row: ReportCell[]): Cell[] =>
  row.map((value, index) => toCell(columns[index]?.type ?? 'text', value));

function toCell(type: ReportColumn['type'], value: ReportCell): Cell {
  if (value === null) return null;
  // Written as text, never as a formula, even when a merchant's name starts with "=".
  if (type === 'text') return { value: String(value), type: String };
  if (type === 'date') {
    return { value: fromDateText(String(value)), type: Date, format: FORMATS.date, align: 'right' };
  }
  const amount = type === 'percent' ? Number(value) / 100 : Number(value);
  return { value: amount, type: Number, format: FORMATS[type] };
}
