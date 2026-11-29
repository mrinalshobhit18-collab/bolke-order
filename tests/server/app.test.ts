import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_BODY_BYTES, createApp } from '../../server/app'
import { MAX_AUDIO_BYTES } from '../../src/speech/contract'

const INDEX = '<!doctype html><title>test shell</title>'

let root = ''
let lines: string[] = []

const app = () => createApp({ staticRoot: join(root, 'dist'), log: (line) => lines.push(line) })

const post = (body: string, path = '/api/parse') =>
  app().request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body })

const order = JSON.stringify({ text: 'do Parle-G', lang: 'hi' })

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'bolke-server-'))
  mkdirSync(join(root, 'dist', 'assets'), { recursive: true })
  writeFileSync(join(root, 'dist', 'index.html'), INDEX)
  writeFileSync(join(root, 'dist', 'favicon.svg'), '<svg/>')
  writeFileSync(join(root, 'dist', 'assets', 'index-abc123.js'), 'export {}')
  // Sits beside the served folder and must stay out of reach.
  writeFileSync(join(root, 'secret.txt'), 'outside-the-root')
})

afterAll(() => rmSync(root, { recursive: true, force: true }))

beforeEach(() => {
  lines = []
  // No test may use a real key or reach a real provider.
  for (const name of [
    'GROQ_API_KEY',
    'GEMINI_API_KEY',
    'SARVAM_API_KEY',
    'LLM_PROVIDER',
    'LLM_MODEL',
  ]) {
    vi.stubEnv(name, '')
  }
  vi.stubGlobal('fetch', () => Promise.reject(new Error('unexpected network call')))
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('POST /api/parse', () => {
  it('returns the handler answer for a bad request', async () => {
    const response = await post('not json')

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: { code: 'bad_request' } })
  })

  it('reads the key from the runtime environment', async () => {
    const response = await post(order)

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: { code: 'missing_key' } })
  })

  it('passes the body to the handler and its reply back', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test-key')
    const sent: string[] = []
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      sent.push(String(init.body))
      return Promise.resolve(
        Response.json({ choices: [{ message: { content: '{"intent":"unknown"}' } }] }),
      )
    })

    const response = await post(order)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ intent: 'unknown' })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toContain('do Parle-G')
  })

  it('keeps the headers the handler sets', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test-key')
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response('', { status: 429, headers: { 'retry-after': '7' } })),
    )

    const response = await post(order)

    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('7')
  })

  it('rejects an oversized body before the handler reads it', async () => {
    const response = await post('x'.repeat(MAX_BODY_BYTES + 1))

    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ error: { code: 'bad_request' } })
  })

  it.each(['PUT', 'DELETE'])('answers %s with 405', async (method) => {
    const response = await app().request('/api/parse', { method })

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, POST')
  })
})

describe('POST /api/transcribe', () => {
  const send = (body: Uint8Array<ArrayBuffer>, path = '/api/transcribe?lang=hi') =>
    app().request(path, { method: 'POST', headers: { 'content-type': 'audio/webm' }, body })

  it('reads the key from the runtime environment', async () => {
    const response = await send(new Uint8Array([1, 2, 3]))

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: { code: 'missing_key' } })
  })

  it('accepts audio far larger than the parse limit', async () => {
    const response = await send(new Uint8Array(MAX_BODY_BYTES * 8))

    expect(await response.json()).toEqual({ error: { code: 'missing_key' } })
  })

  it('rejects oversized audio before the handler reads it', async () => {
    const response = await send(new Uint8Array(MAX_AUDIO_BYTES + 1))

    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ error: { code: 'bad_request' } })
  })

  it('answers PUT with 405', async () => {
    const response = await app().request('/api/transcribe', { method: 'PUT' })

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, POST')
  })

  it('logs the path only', async () => {
    await send(new Uint8Array([1]), '/api/transcribe?lang=hi&note=9876543210')

    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^POST \/api\/transcribe 500 \d+ms$/)
  })
})

describe('warm-up requests', () => {
  it.each(['/api/parse', '/api/transcribe'])('answers GET %s with an empty 204', async (path) => {
    const response = await app().request(path)

    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
  })
})

describe('other API paths', () => {
  it('reports health', async () => {
    const response = await app().request('/api/health')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok' })
  })

  it.each(['/api', '/api/', '/api/speech', '/api/parse.ts'])(
    'answers %s with a JSON 404, never the app shell',
    async (path) => {
      const response = await app().request(path)

      expect(response.status).toBe(404)
      expect(response.headers.get('content-type')).toContain('application/json')
    },
  )
})

describe('static files', () => {
  it.each(['/', '/index.html', '/history', '/history/42'])(
    'serves the app shell for %s and makes the browser recheck it',
    async (path) => {
      const response = await app().request(path)

      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toContain('text/html')
      expect(response.headers.get('cache-control')).toBe('no-cache')
      expect(await response.text()).toBe(INDEX)
    },
  )

  it('lets the browser keep hashed assets', async () => {
    const response = await app().request('/assets/index-abc123.js')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('javascript')
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(await response.text()).toBe('export {}')
  })

  it('rechecks files whose names do not change', async () => {
    const response = await app().request('/favicon.svg')

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-cache')
    await response.text()
  })

  it.each(['/assets/index-old.js', '/missing.png', '/assets/gone'])(
    'answers the missing file %s with 404',
    async (path) => {
      expect((await app().request(path)).status).toBe(404)
    },
  )

  it('does not serve the shell to a POST', async () => {
    expect((await app().request('/history', { method: 'POST' })).status).toBe(404)
  })

  it.each(['/../secret.txt', '/..%2fsecret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt'])(
    'does not leave the served folder for %s',
    async (path) => {
      const response = await app().request(path)

      expect(await response.text()).not.toContain('outside-the-root')
    },
  )

  it('serves no files when no folder is given', async () => {
    expect((await createApp().request('/')).status).toBe(404)
  })
})

describe('request log', () => {
  it('records method, path, status and time, but nothing the owner said', async () => {
    await post(
      JSON.stringify({ text: 'Sharma ji 9876543210', lang: 'hi' }),
      '/api/parse?phone=9876543210',
    )

    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^POST \/api\/parse 500 \d+ms$/)
  })

  it('leaves out health checks and static files', async () => {
    await app().request('/api/health')
    await (await app().request('/')).text()

    expect(lines).toEqual([])
  })
})
