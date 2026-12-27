import type { ZodType } from 'zod';

export type FieldErrors = Record<string, string>;

/** Fields that were left empty become null, which the API treats as "not set". */
export function readForm(form: HTMLFormElement, nullable: string[] = []): Record<string, unknown> {
  const values: Record<string, unknown> = Object.fromEntries(new FormData(form));
  for (const name of nullable) {
    if (typeof values[name] === 'string' && values[name].trim() === '') values[name] = null;
  }
  return values;
}

export function validate<T>(
  schema: ZodType<T>,
  values: unknown,
): { data: T; errors: null } | { data: null; errors: FieldErrors } {
  const result = schema.safeParse(values);
  if (result.success) return { data: result.data, errors: null };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) errors[issue.path.join('.')] ??= issue.message;
  return { data: null, errors };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
