/**
 * The Hono app behind `docker compose up` and `npm run dev`. It only wraps the
 * Web-standard handlers in api/. Keys are read by those handlers, not here.
 */
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { POST as parse } from '../api/parse'
import type { ApiErrorCode } from '../src/parser/contract'

/** Far above the longest text the parse handler accepts, in any script. */
export const MAX_BODY_BYTES = 16 * 1024

export interface AppOptions {
  /** The built web app. Without it, only the API is served. */
  staticRoot?: string
  /** Receives one line for each API request. */
  log?: (line: string) => void
}

const apiError = (code: ApiErrorCode) => ({ error: { code } })

export function createApp({ staticRoot, log }: AppOptions = {}): Hono {
  const app = new Hono()

  // Registered first and without the request log, so health checks stay quiet.
  app.get('/api/health', (c) => c.json({ status: 'ok' }))

  // Never log bodies or query strings: they can hold names and phone numbers.
  app.use('/api/*', async (c, next) => {
    const started = performance.now()
    await next()
    const elapsed = Math.round(performance.now() - started)
    log?.(`${c.req.method} ${c.req.path} ${c.res.status} ${elapsed}ms`)
  })

  const limit = bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => c.json(apiError('bad_request'), 413),
  })

  // M4: add /api/transcribe here, in the same way. WebSocket streaming will
  // also need an upgrade handler on the Node server (see serve.ts).
  app.post('/api/parse', limit, (c) => parse(c.req.raw))
  app.all('/api/parse', (c) => c.json(apiError('bad_request'), 405, { allow: 'POST' }))

  // Every other API path ends here, so it can never receive the app shell.
  const unknownRoute = () => Response.json({ error: { code: 'not_found' } }, { status: 404 })
  app.all('/api', unknownRoute)
  app.all('/api/*', unknownRoute)

  if (staticRoot !== undefined) {
    // Vite puts a content hash in every name under assets/, and only there.
    // The header goes on the finished response: serveStatic's onFound is too late.
    app.use('*', async (c, next) => {
      await next()
      if (!c.res.ok) return
      const hashed = c.req.path.startsWith('/assets/')
      c.res.headers.set(
        'Cache-Control',
        hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
      )
    })
    app.use('*', serveStatic({ root: staticRoot }))

    // A page route gets the app shell. A missing file stays a 404.
    const shell = serveStatic({ root: staticRoot, path: 'index.html' })
    app.get('*', (c, next) => {
      const { path } = c.req
      const isFile = path.startsWith('/assets/') || /\.[^/]*$/.test(path)
      return isFile ? next() : shell(c, next)
    })
  }

  return app
}
