import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Creates the test database if needed and applies every migration. */
export default function setup(): void {
  const options = {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: process.env,
    stdio: 'pipe',
  } as const;
  execSync('npx prisma migrate deploy', options);
  // People from earlier runs cannot be deleted, but they should not receive messages from this one.
  execSync('npx prisma db execute --stdin', {
    ...options,
    input: 'UPDATE "User" SET "isActive" = false;',
  });
}
