/**
 * The Hono app behind `docker compose up` and `npm run dev`. It only wraps the
 * Web-standard handlers in api/. Keys are read by those handlers, not here.
 */
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { GET as warmParse, POST as parse } from '../api/parse'
import { GET as warmTranscribe, POST as transcribe } from '../api/transcribe'
import type { ApiErrorCode } from '../src/parser/contract'
import { MAX_AUDIO_BYTES } from '../src/speech/contract'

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

  const limited = (maxSize: number) =>
    bodyLimit({ maxSize, onError: (c) => c.json(apiError('bad_request'), 413) })

  // GET is the warm-up request. Hono also answers HEAD with the GET route.
  // WebSocket streaming will also need an upgrade handler on the Node server
  // (see serve.ts).
  const routes = [
    { path: '/api/parse', post: parse, get: warmParse, maxSize: MAX_BODY_BYTES },
    { path: '/api/transcribe', post: transcribe, get: warmTranscribe, maxSize: MAX_AUDIO_BYTES },
  ]
  for (const { path, post, get, maxSize } of routes) {
    app.post(path, limited(maxSize), (c) => post(c.req.raw))
    app.get(path, () => get())
    app.all(path, (c) => c.json(apiError('bad_request'), 405, { allow: 'GET, POST' }))
  }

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
