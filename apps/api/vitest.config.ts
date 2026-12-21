import { defineConfig } from 'vitest/config';

// Unit + architecture tests. No database required.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/architecture/**/*.test.ts'],
  },
});
