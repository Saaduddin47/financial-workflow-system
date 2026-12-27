const MAX_INT = 2_147_483_647;

/** Readable references such as EXP-000042. */
export type ReferencePrefix = 'EXP' | 'INV' | 'PAY';

export function formatReference(prefix: ReferencePrefix, number: number): string {
  return `${prefix}-${String(number).padStart(6, '0')}`;
}

/** Reads "EXP-000042", "exp42" or "42". */
export function parseReference(prefix: ReferencePrefix, text: string | undefined): number | null {
  const digits = new RegExp(`^(?:${prefix}-?)?(\\d{1,10})$`, 'i').exec(text ?? '')?.[1];
  const number = Number(digits ?? 0);
  return number > 0 && number <= MAX_INT ? number : null;
}

/** Calendar dates are stored as midnight UTC. */
export function toDateText(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function fromDateText(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}
