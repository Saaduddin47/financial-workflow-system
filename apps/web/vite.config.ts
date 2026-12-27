import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ command, mode }) => {
  // Only the dev server needs the API port. Loading the file for a build would also apply its
  // NODE_ENV=development, and the bundle would ship the development version of React.
  const env: Record<string, string> = command === 'serve' ? loadEnv(mode, rootDir, 'API_') : {};
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5180,
      strictPort: true,
      // Same origin as the app, so the strict refresh cookie is sent.
      proxy: { '/api': `http://127.0.0.1:${env.API_PORT ?? '4000'}` },
    },
    test: {
      include: ['src/**/*.test.ts'],
    },
  };
});
