import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  // Quick tunnels get a new random name each time, so allow the whole domain.
  preview: { allowedHosts: ['.trycloudflare.com'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  // Only this copy of the project: worktrees and review checkouts inside the folder have tests of their own.
  test: { include: ['src/**/*.test.ts'] },
});
