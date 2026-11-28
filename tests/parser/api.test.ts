import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveProvider } from '../../api/_llm'
import { EXAMPLES, catalogueLines } from '../../api/_prompt'
import { POST } from '../../api/parse'
import { SEED_PRODUCTS } from '../../src/catalogue/seed/products'
import { validateResponse } from '../../src/parser/validate'
import { fakeFetch, jsonResponse, wireResponse } from './helpers'

const KEY = 'test-key-not-real'

const completion = (content: string) => jsonResponse({ choices: [{ message: { content } }] })
const good = () => completion(JSON.stringify(wireResponse()))

function request(body: unknown = { text: 'ek kilo chini', lang: 'hi' }): Request {
  return new Request('http://localhost/api/parse', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function provider(...replies: Array<Response | Error>) {
  const server = fakeFetch(...replies)
  vi.stubGlobal('fetch', server.fetch)
  return server
}

async function call(reply: Response | Error, body?: unknown) {
  const server = provider(reply)
  const response = await POST(request(body))
  const text = await response.text()
  return { response, text, body: JSON.parse(text) as unknown, calls: server.calls }
}

function sentBody(calls: ReturnType<typeof fakeFetch>['calls']) {
  return JSON.parse(String(calls[0]?.init?.body)) as {
    model: string
    temperature: number
    messages: Array<{ role: string; content: string }>
    response_format: { type: string; json_schema?: { strict: boolean } }
    reasoning_effort?: string
    include_reasoning?: boolean
  }
}

beforeEach(() => {
  // Blank out anything set in the shell, so tests never use a real key.
  vi.stubEnv('LLM_PROVIDER', '')
  vi.stubEnv('LLM_MODEL', '')
  vi.stubEnv('GROQ_API_KEY', KEY)
  vi.stubEnv('GEMINI_API_KEY', '')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('provider configuration', () => {
  it('uses Groq with gpt-oss-120b by default', () => {
    expect(resolveProvider({ GROQ_API_KEY: KEY })).toMatchObject({
      ok: true,
      config: {
        baseUrl: 'https://api.groq.com/openai/v1',
        model: 'openai/gpt-oss-120b',
        apiKey: KEY,
        strictSchema: true,
      },
    })
  })

  it('switches to Gemini by environment only', () => {
    const env = { LLM_PROVIDER: 'gemini', LLM_MODEL: 'some-model', GEMINI_API_KEY: KEY }

    expect(resolveProvider(env)).toMatchObject({
      ok: true,
      config: {
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        model: 'some-model',
        strictSchema: false,
        extraBody: {},
      },
    })
  })

  it.each<[string, Record<string, string>, string]>([
    ['no key', {}, 'missing_key'],
    ['a blank key', { GROQ_API_KEY: '  ' }, 'missing_key'],
    ["only the other provider's key", { GEMINI_API_KEY: KEY }, 'missing_key'],
    ['an unknown provider', { LLM_PROVIDER: 'acme', GROQ_API_KEY: KEY }, 'bad_config'],
    ['Gemini without a model', { LLM_PROVIDER: 'gemini', GEMINI_API_KEY: KEY }, 'bad_config'],
  ])('reports %s', (_label, env, code) => {
    expect(resolveProvider(env)).toEqual({ ok: false, code })
  })
})

describe('prompt', () => {
  it('lists every available seed product by ID', () => {
    const lines = catalogueLines('ta')

    expect(lines).toHaveLength(SEED_PRODUCTS.filter((product) => !product.retired).length)
    expect(lines.find((line) => line.startsWith('sugar:'))).toContain('sarkarai')
  })

  it('has examples that pass the same validation as real replies', () => {
    expect(EXAMPLES.length).toBeGreaterThan(0)
    for (const { text, response } of EXAMPLES) {
      expect(validateResponse(response, text), text).toMatchObject({ ok: true })
    }
  })
})

describe('POST /api/parse', () => {
  it("returns the model's JSON", async () => {
    const { response, body } = await call(good())

    expect(response.status).toBe(200)
    expect(body).toEqual(wireResponse())
  })

  it('calls the provider with a strict schema and the shop catalogue', async () => {
    const { calls } = await call(good())
    const sent = sentBody(calls)

    expect(calls[0]?.url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBe(`Bearer ${KEY}`)
    expect(sent).toMatchObject({
      model: 'openai/gpt-oss-120b',
      temperature: 0,
      reasoning_effort: 'low',
      include_reasoning: false,
      response_format: { type: 'json_schema', json_schema: { strict: true } },
    })
    expect(sent.messages[0]?.content).toContain('sugar:')
    expect(sent.messages.at(-1)).toEqual({ role: 'user', content: 'ek kilo chini' })
  })

  it('uses plain JSON mode for Gemini', async () => {
    vi.stubEnv('LLM_PROVIDER', 'gemini')
    vi.stubEnv('LLM_MODEL', 'some-model')
    vi.stubEnv('GEMINI_API_KEY', KEY)

    const { calls } = await call(good())

    expect(calls[0]?.url).toContain('generativelanguage.googleapis.com')
    expect(sentBody(calls).response_format).toEqual({ type: 'json_object' })
    expect(sentBody(calls).reasoning_effort).toBeUndefined()
  })

  it.each<[string, unknown]>([
    ['broken JSON', '{'],
    ['no text', { lang: 'hi' }],
    ['blank text', { text: '  ', lang: 'hi' }],
    ['an unknown language', { text: 'chini', lang: 'fr' }],
    ['text over 500 characters', { text: 'a'.repeat(501), lang: 'hi' }],
  ])('rejects %s without calling the provider', async (_label, input) => {
    const { response, body, calls } = await call(good(), input)

    expect(response.status).toBe(400)
    expect(body).toEqual({ error: { code: 'bad_request' } })
    expect(calls).toHaveLength(0)
  })

  it('reports a missing key without calling the provider', async () => {
    vi.stubEnv('GROQ_API_KEY', '')

    const { response, body, calls } = await call(good())

    expect(response.status).toBe(500)
    expect(body).toEqual({ error: { code: 'missing_key' } })
    expect(calls).toHaveLength(0)
  })

  it.each<[string, () => Response | Error, number, string]>([
    ['a rejected key', () => jsonResponse({}, 401), 502, 'bad_config'],
    ['a forbidden key', () => jsonResponse({}, 403), 502, 'bad_config'],
    ['a retired model', () => jsonResponse({}, 404), 502, 'bad_config'],
    [
      'rejected model output',
      () =>
        jsonResponse(
          { error: { message: 'Generated JSON does not match the expected schema.' } },
          400,
        ),
      502,
      'invalid_model_output',
    ],
    ['another 400', () => jsonResponse({ error: { message: 'bad' } }, 400), 502, 'upstream_error'],
    ['content that is not JSON', () => completion('Sure! Here is'), 502, 'invalid_model_output'],
    ['no content', () => jsonResponse({ choices: [] }), 502, 'invalid_model_output'],
    ['a provider failure', () => jsonResponse('oops', 503), 502, 'upstream_error'],
    ['a network failure', () => new TypeError('fetch failed'), 502, 'upstream_error'],
    ['a timeout', () => new DOMException('timed out', 'TimeoutError'), 504, 'upstream_timeout'],
  ])('maps %s', async (_label, reply, status, code) => {
    const { response, body, text, calls } = await call(reply())

    expect(response.status).toBe(status)
    expect(body).toEqual({ error: { code } })
    expect(text).not.toContain(KEY)
    expect(calls).toHaveLength(1)
  })

  it('passes on a rate limit and its Retry-After', async () => {
    const { response, body } = await call(jsonResponse({}, 429, { 'Retry-After': '7' }))

    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('7')
    expect(body).toEqual({ error: { code: 'rate_limited', retryAfterSeconds: 7 } })
  })

  it('never echoes provider text, which could contain the key', async () => {
    const { text } = await call(jsonResponse({ error: { message: `bad key ${KEY}` } }, 401))

    expect(text).not.toContain(KEY)
  })
})
