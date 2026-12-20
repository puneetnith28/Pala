import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'services/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    environment: 'node',
    // The demo tests play whole simulated nights; 5 s is too tight on a loaded machine.
    testTimeout: 20_000,
  },
});
