import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Creates the test database if needed and applies every migration. */
export default function setup(): void {
  execSync('npx prisma migrate deploy', {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: process.env,
    stdio: 'pipe',
  });
}
