import { defineConfig } from 'vitest/config';

// Use the same workspace imports as the IDE. Artifact tests deliberately use package exports.
export const nodeTests = defineConfig({
  resolve: { tsconfigPaths: true },
  test: { environment: 'node' },
});

export const integrationTests = defineConfig({
  ...nodeTests,
  test: { ...nodeTests.test, maxWorkers: '50%', testTimeout: 30_000 },
});
