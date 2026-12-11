import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const umbrella = fileURLToPath(new URL('../../packages/bm-pdf-view/src/', import.meta.url));
const registryUi = fileURLToPath(new URL('../ui/', import.meta.url));

// The registry's files import `bm-pdf-view/<subpath>` (the npm package) and the shadcn aliases
// (`@/lib/...`, `@/hooks/...`). Here both point at the workspace sources.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  resolve: {
    alias: [
      { find: /^bm-pdf-view\/(.*)$/, replacement: `${umbrella}$1.ts` },
      { find: /^@\/(lib|hooks)\/(.*)$/, replacement: `${registryUi}$1/$2` },
    ],
  },
  test: {
    include: ['**/*.test.ts'],
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
