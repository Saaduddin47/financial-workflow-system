import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, rootDir, 'API_');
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
