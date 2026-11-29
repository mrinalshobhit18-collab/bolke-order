import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react()],
  server: {
    // `npm run dev` runs the API separately (server/dev.ts).
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } },
  },
})
