import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@aether/shared-types': path.resolve(__dirname, '../../packages/shared-types/src/index.ts'),
      '@aether/design-tokens': path.resolve(__dirname, '../../packages/design-tokens/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts', 'src/**/*.test.ts'],
  },
});
