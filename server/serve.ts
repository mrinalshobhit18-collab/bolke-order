import { serve } from '@hono/node-server'
import type { Hono } from 'hono'

/** Longer than the model request limit, so a parse in progress can finish. */
const SHUTDOWN_LIMIT_MS = 9_000

export function startServer(app: Hono, address: { hostname: string; port: number }): void {
  const server = serve({ fetch: app.fetch, ...address }, () => {
    console.log(`Listening on http://${address.hostname}:${address.port}`)
  })

  // Node runs as the first process in the container, where a signal with no
  // handler is ignored and `docker stop` would have to kill it.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      server.close(() => process.exit(0))
      setTimeout(() => process.exit(0), SHUTDOWN_LIMIT_MS).unref()
    })
  }
}
