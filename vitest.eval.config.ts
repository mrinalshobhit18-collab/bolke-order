import { defineConfig } from 'vitest/config'

/** The opt-in live evaluation. `npm test` does not include it. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/eval-*.test.ts'],
    setupFiles: ['fake-indexeddb/auto', './scripts/load-env.setup.ts'],
    // Requests are spaced out to stay within the provider's rate limit.
    testTimeout: 60 * 60_000,
    disableConsoleIntercept: true,
  },
})
