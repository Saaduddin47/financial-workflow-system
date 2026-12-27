import { COMPANY_TIME_ZONE } from '@finance/shared';

const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const dateTimeFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: COMPANY_TIME_ZONE,
});

/** For calendar dates such as 2026-12-27, which must not shift with the time zone. */
export function formatDate(date: string): string {
  return dateFormat.format(new Date(`${date}T00:00:00Z`));
}

export function formatDateTime(timestamp: string): string {
  return dateTimeFormat.format(new Date(timestamp));
}

const HOUR_MS = 3_600_000;

export function formatDue(dueAt: string, now = Date.now()): { text: string; overdue: boolean } {
  const hours = (new Date(dueAt).getTime() - now) / HOUR_MS;
  if (hours <= 0) return { text: 'Overdue', overdue: true };
  if (hours < 1) return { text: 'Due within an hour', overdue: false };
  if (hours < 48) return { text: `Due in ${Math.floor(hours)} h`, overdue: false };
  return { text: `Due in ${Math.floor(hours / 24)} days`, overdue: false };
}

export function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${Number((bytes / 1024 / 1024).toFixed(1))} MB`;
}
