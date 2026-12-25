import { defineConfig } from 'vitest/config';

// These tests execute installed entrypoints and require a completed workspace build.
export default defineConfig({
  test: { include: ['tests/*.artifact.ts', 'apps/*/tests/**/*.artifact.ts', 'packages/*/tests/**/*.artifact.ts'], testTimeout: 30_000 },
});
