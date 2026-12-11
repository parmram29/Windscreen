import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Every package or app with its own vitest.config.ts is a test project.
    projects: ['packages/*/vitest.config.ts', 'apps/*/vitest.config.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**', 'apps/api/src/**'],
      thresholds: { lines: 85, functions: 85, branches: 80, statements: 85 },
    },
  },
});
