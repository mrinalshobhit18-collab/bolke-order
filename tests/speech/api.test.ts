/** The transcribe function, with a stubbed provider. Nothing calls the network. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from '../../api/transcribe'
import { MAX_AUDIO_BYTES, TRANSCRIBE_PATH } from '../../src/speech/contract'
import { fakeFetch, jsonResponse } from '../parser/helpers'

const KEY = 'test-sarvam-key-not-real'
const AUDIO = new Uint8Array([26, 69, 223, 163, 1, 2, 3, 4])

interface RequestOptions {
  lang?: string | null
  type?: string
  body?: Uint8Array<ArrayBuffer>
}

function request({ lang = 'hi', type = 'audio/webm;codecs=opus', body = AUDIO }: RequestOptions = {}) {
  const query = lang === null ? '' : `?lang=${lang}`
  return new Request(`http://localhost${TRANSCRIBE_PATH}${query}`, {
    method: 'POST',
    headers: { 'content-type': type },
    body,
  })
}

const transcript = (text: string) =>
  jsonResponse({ request_id: 'r1', transcript: text, language_code: 'hi-IN' })

function provider(...replies: Array<Response | Error>) {
  const server = fakeFetch(...replies)
  vi.stubGlobal('fetch', server.fetch)
  return server
}

async function call(reply: Response | Error, options?: RequestOptions) {
  const server = provider(reply)
  const response = await POST(request(options))
  const text = await response.text()
  return { response, text, body: JSON.parse(text) as unknown, calls: server.calls }
}

function sentForm(calls: ReturnType<typeof fakeFetch>['calls']): FormData {
  const body = calls[0]?.init?.body
  if (!(body instanceof FormData)) throw new Error('no form data was sent')
  return body
}

beforeEach(() => {
  vi.stubEnv('SARVAM_API_KEY', KEY)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('the request to the provider', () => {
  it('sends the key, model, mode and shop locale', async () => {
    const { calls } = await call(transcript('ek kilo chini'))

    expect(calls[0]?.url).toBe('https://api.sarvam.ai/speech-to-text')
    expect(calls[0]?.init?.method).toBe('POST')
    expect(new Headers(calls[0]?.init?.headers).get('api-subscription-key')).toBe(KEY)
    const form = sentForm(calls)
    expect(form.get('model')).toBe('saaras:v4')
    expect(form.get('mode')).toBe('codemix')
    expect(form.get('language_code')).toBe('hi-IN')
    expect(form.has('keyterms')).toBe(false)
  })

  it('leaves the multipart content type to fetch, so that it has a boundary', async () => {
    const { calls } = await call(transcript('x'))

    expect(new Headers(calls[0]?.init?.headers).has('content-type')).toBe(false)
  })

  it.each([
    ['audio/webm;codecs=opus', 'audio/webm', 'audio.webm'],
    ['audio/mp4', 'audio/mp4', 'audio.mp4'],
    ['audio/ogg; codecs=opus', 'audio/ogg', 'audio.ogg'],
    ['Audio/WAV', 'audio/wav', 'audio.wav'],
  ])('sends %s as %s, with the same bytes', async (type, sentType, name) => {
    const { calls } = await call(transcript('x'), { type })

    const file = sentForm(calls).get('file')
    if (!(file instanceof File)) throw new Error('no file was sent')
    expect(file.type).toBe(sentType)
    expect(file.name).toBe(name)
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(AUDIO)
  })

  it.each([
    ['hi', 'hi-IN'],
    ['bn', 'bn-IN'],
    ['mr', 'mr-IN'],
    ['te', 'te-IN'],
    ['ta', 'ta-IN'],
    ['gu', 'gu-IN'],
    ['kn', 'kn-IN'],
    ['ml', 'ml-IN'],
    ['or', 'od-IN'],
    ['pa', 'pa-IN'],
    ['en', 'en-IN'],
  ])('sends %s as %s', async (lang, code) => {
    const { calls } = await call(transcript('x'), { lang })

    expect(sentForm(calls).get('language_code')).toBe(code)
  })
})

describe('the reply', () => {
  it('returns only the transcript, trimmed', async () => {
    const { response, body } = await call(transcript('  ek kilo chini  '))

    expect(response.status).toBe(200)
    expect(body).toEqual({ transcript: 'ek kilo chini' })
  })

  it('passes an empty transcript on', async () => {
    const { body } = await call(transcript(''))

    expect(body).toEqual({ transcript: '' })
  })

  it.each<[string, Response]>([
    ['no transcript', jsonResponse({ request_id: 'r1' })],
    ['a transcript that is not text', jsonResponse({ transcript: 5 })],
    ['a body that is not JSON', new Response('<html>', { status: 200 })],
  ])('rejects %s', async (_label, reply) => {
    const { response, body } = await call(reply)

    expect(response.status).toBe(502)
    expect(body).toEqual({ error: { code: 'upstream_error' } })
  })
})

describe('rejected requests', () => {
  it.each<[string, RequestOptions]>([
    ['no language', { lang: null }],
    ['an unknown language', { lang: 'xx' }],
    ['an unknown audio type', { type: 'video/mp4' }],
    ['a text body', { type: 'application/json' }],
    ['an empty body', { body: new Uint8Array() }],
  ])('answers %s without calling the provider', async (_label, options) => {
    const { response, body, calls } = await call(transcript('x'), options)

    expect(response.status).toBe(400)
    expect(body).toEqual({ error: { code: 'bad_request' } })
    expect(calls).toHaveLength(0)
  })

  it('answers an oversized body with 413', async () => {
    const { response, calls } = await call(transcript('x'), {
      body: new Uint8Array(MAX_AUDIO_BYTES + 1),
    })

    expect(response.status).toBe(413)
    expect(calls).toHaveLength(0)
  })

  it('reports a missing key without calling the provider', async () => {
    vi.stubEnv('SARVAM_API_KEY', '  ')

    const { response, body, calls } = await call(transcript('x'))

    expect(response.status).toBe(500)
    expect(body).toEqual({ error: { code: 'missing_key' } })
    expect(calls).toHaveLength(0)
  })
})

describe('provider errors', () => {
  const failed = (status: number, code = 'x', headers: Record<string, string> = {}) =>
    new Response(JSON.stringify({ error: { message: `secret detail ${KEY}`, code } }), {
      status,
      headers,
    })

  it.each<[string, Response | Error, number, string]>([
    ['a rejected key', failed(403, 'invalid_api_key_error'), 502, 'bad_config'],
    ['401', failed(401), 502, 'bad_config'],
    ['an unknown model', failed(404), 502, 'bad_config'],
    [
      'a deprecated model',
      jsonResponse({ detail: 'Model is deprecated' }, 400),
      502,
      'bad_config',
    ],
    ['no credits', failed(402, 'insufficient_quota_error'), 502, 'quota'],
    ['a spent seat budget', failed(429, 'seat_budget_exhausted_error'), 502, 'quota'],
    ['a rate limit', failed(429, 'rate_limit_exceeded_error'), 429, 'rate_limited'],
    ['unusable audio', failed(400, 'invalid_request_error'), 422, 'audio_rejected'],
    ['422', failed(422), 422, 'audio_rejected'],
    ['500', failed(500), 502, 'upstream_error'],
    ['503', failed(503), 502, 'upstream_error'],
    ['a network failure', new TypeError('fetch failed'), 502, 'upstream_error'],
    ['a timeout', new DOMException('timed out', 'TimeoutError'), 504, 'upstream_timeout'],
  ])('maps %s', async (_label, reply, status, code) => {
    const { response, body, text } = await call(reply)

    expect(response.status).toBe(status)
    expect(body).toEqual({ error: { code } })
    expect(text).not.toContain(KEY)
    expect(text).not.toContain('secret detail')
  })

  it('passes on how long to wait', async () => {
    const { response, body } = await call(failed(429, 'x', { 'retry-after': '6.2' }))

    expect(response.headers.get('retry-after')).toBe('7')
    expect(body).toEqual({ error: { code: 'rate_limited', retryAfterSeconds: 7 } })
  })

  it('does not retry', async () => {
    const { calls } = await call(failed(503))

    expect(calls).toHaveLength(1)
  })
})

describe('GET', () => {
  it('warms the function without a key or a provider call', async () => {
    vi.stubEnv('SARVAM_API_KEY', '')
    const server = provider()

    const response = GET()

    expect(response.status).toBe(204)
    expect(server.calls).toHaveLength(0)
  })
})
