import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL must point to a database whose name ends in _test');
}

// Also read by the global setup, which runs in this process.
process.env.DATABASE_URL = databaseUrl;

// A separate Redis database, so tests never take jobs from a worker that is running locally.
const redisUrl = new URL('/1', process.env.REDIS_URL ?? 'redis://127.0.0.1:6379').href;

export default defineConfig({
  // SWC emits the decorator metadata that NestJS dependency injection needs.
  plugins: [
    swc.vite({
      jsc: {
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
        target: 'es2023',
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    // Integration tests make many real requests, and a busy machine can be several times slower.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl,
      REDIS_URL: redisUrl,
      LOGIN_ATTEMPTS_PER_MINUTE: '1000',
      S3_BUCKET: 'finance-documents-test',
    },
  },
});
