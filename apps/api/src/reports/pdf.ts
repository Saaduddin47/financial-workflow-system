import { createRequire } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import {
  COMPANY_TIME_ZONE,
  formatMoney,
  type Report,
  type ReportCell,
  type ReportColumn,
} from '@finance/shared';
import PDFDocument from 'pdfkit';

/** Drawing a PDF is slow, and nobody reads a longer one. The spreadsheet has no such limit. */
export const MAX_PDF_ROWS = 2000;

// Includes the rupee sign and Devanagari, which the fonts built into PDF readers lack.
const { resolve } = createRequire(import.meta.url);
const REGULAR = resolve('@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf');
const BOLD = resolve('@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf');

const COLORS = {
  ink: '#04202B',
  muted: '#44606C',
  brand: '#08706F',
  line: '#D3DFE2',
  band: '#F3F8F8',
};
const MARGIN = 36;
const PADDING = 5;
const FONT_SIZE = 8;
const ROW_HEIGHT = 19;
const WEIGHTS = { text: 1.5, money: 1.25, number: 0.8, percent: 0.7, date: 1 };

const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const stampFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: COMPANY_TIME_ZONE,
});
const formatDate = (date: string) => dateFormat.format(new Date(`${date}T00:00:00Z`));

export function describeRange({ from, to, department, description }: Report): string {
  const where = department ? ` · ${department}` : '';
  return `${formatDate(from)} to ${formatDate(to)}${where} · ${description}`;
}

function show(type: ReportColumn['type'], value: ReportCell): string {
  if (value === null) return '';
  if (type === 'money') return formatMoney(String(value));
  if (type === 'date') return formatDate(String(value));
  if (type === 'percent') return `${value}%`;
  return String(value);
}

export async function toPdf(report: Report, author: string): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: MARGIN,
    bufferPages: true,
    info: { Title: report.title, Author: author },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<void>((done, fail) => {
    doc.on('end', done);
    doc.on('error', fail);
  });
  doc.registerFont('regular', REGULAR);
  doc.registerFont('bold', BOLD);

  const width = doc.page.width - MARGIN * 2;
  // The last line of each page is kept for the page number.
  const bottom = doc.page.height - MARGIN - 16;
  const weight = report.columns.reduce((sum, { type }) => sum + WEIGHTS[type], 0);
  const widths = report.columns.map(({ type }) => (WEIGHTS[type] / weight) * width);
  let y = MARGIN;

  const line = (cells: string[], font: 'regular' | 'bold', color: string, fill?: string) => {
    if (fill) doc.rect(MARGIN, y, width, ROW_HEIGHT).fill(fill);
    doc.font(font).fontSize(FONT_SIZE).fillColor(color);
    let x = MARGIN;
    cells.forEach((cell, index) => {
      const room = (widths[index] ?? 0) - PADDING * 2;
      doc.text(fit(doc, cell, room), x + PADDING, y + 4, {
        width: room + 1,
        align: report.columns[index]?.type === 'text' ? 'left' : 'right',
        lineBreak: false,
      });
      x += widths[index] ?? 0;
    });
    y += ROW_HEIGHT;
  };
  const header = () =>
    line(
      report.columns.map(({ label }) => label),
      'bold',
      '#FFFFFF',
      COLORS.brand,
    );
  const nextPageIfFull = () => {
    if (y + ROW_HEIGHT <= bottom) return;
    doc.addPage();
    y = MARGIN;
    header();
  };

  doc.font('bold').fontSize(18).fillColor(COLORS.ink).text(report.title, MARGIN, y);
  doc.font('regular').fontSize(9).fillColor(COLORS.muted).text(describeRange(report));
  y = doc.y + 12;
  header();
  if (report.rows.length === 0) line(['Nothing to show'], 'regular', COLORS.muted);
  for (const [index, row] of report.rows.entries()) {
    nextPageIfFull();
    const cells = report.columns.map(({ type }, column) => show(type, row[column] ?? null));
    line(cells, 'regular', COLORS.ink, index % 2 ? COLORS.band : undefined);
    // Lets the server answer other requests in between.
    if (index % 50 === 49) await setImmediate();
  }
  if (report.totals) {
    nextPageIfFull();
    doc
      .moveTo(MARGIN, y)
      .lineTo(MARGIN + width, y)
      .strokeColor(COLORS.ink)
      .stroke();
    const { totals } = report;
    line(
      report.columns.map(({ type }, column) => show(type, totals[column] ?? null)),
      'bold',
      COLORS.ink,
    );
  }

  const { count } = doc.bufferedPageRange();
  const stamp = `Created ${stampFormat.format(new Date())} by ${author}`;
  for (let page = 0; page < count; page += 1) {
    doc.switchToPage(page);
    doc.font('regular').fontSize(FONT_SIZE).fillColor(COLORS.muted);
    const at = doc.page.height - MARGIN - 12;
    doc.text(stamp, MARGIN, at, { lineBreak: false });
    const label = `Page ${page + 1} of ${count}`;
    doc.text(label, MARGIN + width - doc.widthOfString(label), at, { lineBreak: false });
  }
  doc.end();
  await finished;
  return Buffer.concat(chunks);
}

/** Shortens text that is wider than its column. */
function fit(doc: PDFKit.PDFDocument, text: string, room: number): string {
  if (doc.widthOfString(text) <= room) return text;
  const letters = [...text];
  let low = 0;
  let high = letters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (doc.widthOfString(`${letters.slice(0, middle).join('')}…`) <= room) low = middle;
    else high = middle - 1;
  }
  return `${letters.slice(0, low).join('')}…`;
}
