import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // The browser tests drive a real Chromium and lean on timing; on a busy CI runner one can
    // miss a frame. Retried there, never locally, so a real failure still shows.
    retry: process.env.CI ? 2 : 0,
  },
});
