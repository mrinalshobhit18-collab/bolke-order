import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    // Must load before Dexie so that Dexie sees an IndexedDB implementation.
    setupFiles: ['fake-indexeddb/auto'],
  },
})
