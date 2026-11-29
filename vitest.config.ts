import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/set-env.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    hookTimeout: 180000,
    testTimeout: 30000,
  },
});
