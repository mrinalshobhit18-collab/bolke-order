import { defineConfig } from 'vite'

/** Bundles the server and its dependencies, so the image needs no node_modules. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'server/index.ts',
    outDir: 'dist-server',
    target: 'node22',
    rolldownOptions: { output: { entryFileNames: 'server.mjs' } },
  },
})
