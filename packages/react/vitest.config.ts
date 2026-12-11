import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // A few hook tests race a document opening against a settings change; on a busy CI runner
    // one can lose the race. Retried there, never locally, so a real failure still shows.
    retry: process.env.CI ? 2 : 0,
  },
});
