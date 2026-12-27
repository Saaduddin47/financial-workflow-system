import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.url(),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  LOGIN_ATTEMPTS_PER_MINUTE: z.coerce.number().int().positive().default(10),
  /** How many proxies in front of the API may say what the visitor's IP address is. */
  TRUSTED_PROXIES: z.coerce.number().int().min(0).default(0),
  /** Leave out to switch metrics off. */
  METRICS_PORT: z.coerce.number().int().positive().optional(),
  /** Holds the time of the last backup, for monitoring. */
  BACKUP_STATUS_FILE: z.string().optional(),
  S3_ENDPOINT: z.url(),
  /** Where browsers open documents, when that differs from the address the API uses. */
  S3_PUBLIC_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(3),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(8),
  REDIS_URL: z.url(),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.email(),
});

/** Everything in .env.example is public, so it must never protect real data. */
const PUBLIC_VALUES = /local-only/;

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Reads and validates configuration once. Real environment variables win over the .env file. */
export function getEnv(): Env {
  if (cached) return cached;

  const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }

  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  const { NODE_ENV, JWT_ACCESS_SECRET, DATABASE_URL, S3_SECRET_KEY } = result.data;
  if (
    NODE_ENV === 'production' &&
    [JWT_ACCESS_SECRET, DATABASE_URL, S3_SECRET_KEY].some((value) => PUBLIC_VALUES.test(value))
  ) {
    throw new Error('The example secrets cannot be used in production');
  }
  cached = result.data;
  return cached;
}
