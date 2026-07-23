import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.prop.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/client/**/*.ts']
    }
  },
  resolve: {
    alias: {
      '@shared': './src/shared',
      '@server': './src/server',
      '@client': './src/client'
    }
  }
});
