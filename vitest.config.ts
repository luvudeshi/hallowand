import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      planchette: resolve(import.meta.dirname, 'kit/src/index.ts'),
      hallowand: resolve(import.meta.dirname, 'kit/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
