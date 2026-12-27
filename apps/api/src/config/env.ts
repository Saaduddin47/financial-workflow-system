import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Set by hosts such as Vercel, and then used instead of API_PORT. */
  PORT: z.coerce.number().int().positive().optional(),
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
  /** Where documents are kept: any S3-compatible service, or Vercel's private storage. */
  DOCUMENT_STORAGE: z.enum(['s3', 'vercel-blob']).default('s3'),
  /** Lets Vercel start the background jobs, where no worker is running. */
  CRON_SECRET: z.string().min(16).optional(),
  /** Only the worker needs Redis. */
  REDIS_URL: z.url().optional(),
  /** Leave out to send no email. People still get notifications in the app. */
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.email(),
});

const s3Schema = z.object({
  S3_ENDPOINT: z.url(),
  /** Where browsers open documents, when that differs from the address the API uses. */
  S3_PUBLIC_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(3),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(8),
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

  cached = read(envSchema);
  const { JWT_ACCESS_SECRET, DATABASE_URL } = cached;
  refusePublicValues(JWT_ACCESS_SECRET, DATABASE_URL);
  return cached;
}

/** Only read where documents are kept on an S3-compatible service. */
export function getS3Settings(): z.infer<typeof s3Schema> {
  getEnv();
  const settings = read(s3Schema);
  refusePublicValues(settings.S3_SECRET_KEY);
  return settings;
}

function read<T extends z.ZodType>(schema: T): z.infer<T> {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

function refusePublicValues(...secrets: string[]): void {
  if (process.env.NODE_ENV === 'production' && secrets.some((value) => PUBLIC_VALUES.test(value))) {
    throw new Error('The example secrets cannot be used in production');
  }
}
