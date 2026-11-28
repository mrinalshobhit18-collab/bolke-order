import { describe, expect, it } from 'vitest'
import { parseOrder, type ParserDeps } from '../../src/parser/parser'
import { fakeFetch, jsonResponse, wireItem, wireResponse } from './helpers'

const INPUT = { text: 'ek kilo chini', lang: 'hi' } as const
const GOOD = () => jsonResponse(wireResponse())
const apiError = (code: string, status: number, headers?: HeadersInit) =>
  jsonResponse({ error: { code } }, status, headers)

async function run(replies: Array<Response | Error>, deps: ParserDeps = {}) {
  const server = fakeFetch(...replies)
  const result = await parseOrder(INPUT, { fetch: server.fetch, ...deps })
  return { result, calls: server.calls }
}

describe('parseOrder', () => {
  it('posts the text and language to the server function', async () => {
    const { calls } = await run([GOOD()])

    expect(calls[0]?.url).toBe('/api/parse')
    expect(calls[0]?.init?.method).toBe('POST')
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual(INPUT)
  })

  it('returns a typed order with the proposal kept apart from the phrase', async () => {
    const { result } = await run([GOOD()])

    expect(result).toEqual({
      ok: true,
      order: {
        intent: 'add_items',
        lang: 'hi',
        transcript: 'ek kilo chini',
        items: [
          {
            spokenText: 'ek kilo chini',
            phrase: 'chini',
            measure: { value: 1, unit: 'kg' },
            count: null,
            countUnit: null,
            unrecognizedUnit: false,
            pricePaise: null,
            confidence: 0.9,
            proposal: { productId: 'sugar' },
          },
        ],
        customer: { name: null, phone: null },
        answer: null,
        removalReasonHint: null,
      },
    })
  })

  it('keeps a removal reason only for a removal', async () => {
    const { result } = await run([jsonResponse(wireResponse({ removal_reason: 'wrong_product' }))])

    expect(result).toMatchObject({ ok: true, order: { removalReasonHint: null } })
  })

  it('ignores blank text without calling the server', async () => {
    const server = fakeFetch(GOOD())

    const result = await parseOrder({ text: '  ', lang: 'hi' }, { fetch: server.fetch })

    expect(result).toMatchObject({ ok: true, order: { intent: 'unknown', items: [] } })
    expect(server.calls).toHaveLength(0)
  })

  describe('one retry on a malformed reply', () => {
    it.each<[string, () => Response]>([
      ['broken JSON', () => jsonResponse('{"intent": "add_it')],
      ['an HTML page', () => jsonResponse('<!doctype html><title>app</title>')],
      ['a wrong shape', () => jsonResponse({ intent: 'add_items' })],
      ['an unrecognised intent', () => jsonResponse({ ...wireResponse(), intent: 'dance' })],
      [
        'a translated phrase',
        () => jsonResponse(wireResponse({ items: [wireItem({ phrase: 'sugar' })] })),
      ],
      ['invalid model output', () => apiError('invalid_model_output', 502)],
    ])('retries after %s and succeeds', async (_label, bad) => {
      const { result, calls } = await run([bad(), GOOD()])

      expect(result.ok).toBe(true)
      expect(calls).toHaveLength(2)
    })

    it('gives up after the second bad reply', async () => {
      const { result, calls } = await run([jsonResponse('nope')])

      expect(result).toEqual({
        ok: false,
        transcript: INPUT.text,
        error: { code: 'invalid_response' },
      })
      expect(calls).toHaveLength(2)
    })

    it('reports the error from the retry if it differs', async () => {
      const { result } = await run([jsonResponse('nope'), apiError('rate_limited', 429)])

      expect(result).toMatchObject({ ok: false, error: { code: 'rate_limited' } })
    })
  })

  describe('an answer that was not copied from the text', () => {
    const answered = (text: string) =>
      jsonResponse(
        wireResponse({ intent: 'answer', items: [], answer: { text, yes_no: null } }),
      )
    const reply = { text: 'Station Road wale', lang: 'hi' } as const

    it('is retried once', async () => {
      const server = fakeFetch(answered('Gandhi Nagar'), answered('Station Road'))

      const result = await parseOrder(reply, { fetch: server.fetch })

      expect(result).toMatchObject({ ok: true, order: { answer: { text: 'Station Road' } } })
      expect(server.calls).toHaveLength(2)
    })

    it('is an error if the retry is not copied either', async () => {
      const server = fakeFetch(answered('Gandhi Nagar'))

      const result = await parseOrder(reply, { fetch: server.fetch })

      expect(result).toEqual({
        ok: false,
        transcript: reply.text,
        error: { code: 'invalid_response' },
      })
      expect(server.calls).toHaveLength(2)
    })
  })

  describe('errors are returned, not retried and never thrown', () => {
    it.each<[string, () => Response, object]>([
      [
        '429 with Retry-After',
        () => apiError('rate_limited', 429, { 'Retry-After': '12' }),
        { code: 'rate_limited', retryAfterSeconds: 12 },
      ],
      [
        '429 without Retry-After',
        () => jsonResponse('Too Many Requests', 429),
        { code: 'rate_limited', retryAfterSeconds: null },
      ],
      ['a missing key', () => apiError('missing_key', 500), { code: 'missing_key' }],
      ['a bad configuration', () => apiError('bad_config', 502), { code: 'bad_config' }],
      ['a bad request', () => apiError('bad_request', 400), { code: 'bad_request' }],
      ['an upstream timeout', () => apiError('upstream_timeout', 504), { code: 'timeout' }],
      ['a platform timeout page', () => jsonResponse('<html>', 504), { code: 'timeout' }],
      ['an upstream error', () => apiError('upstream_error', 502), { code: 'server_error' }],
      ['an HTML 500', () => jsonResponse('<html>', 500), { code: 'server_error' }],
      ['a missing function', () => jsonResponse('Not Found', 404), { code: 'server_error' }],
    ])('%s', async (_label, reply, error) => {
      const { result, calls } = await run([reply()])

      expect(result).toEqual({ ok: false, transcript: INPUT.text, error })
      expect(calls).toHaveLength(1)
    })

    it('reports offline without calling when the browser is offline', async () => {
      const { result, calls } = await run([GOOD()], { isOnline: () => false })

      expect(result).toMatchObject({ ok: false, error: { code: 'offline' } })
      expect(calls).toHaveLength(0)
    })

    it('reports offline when the network request fails', async () => {
      const { result, calls } = await run([new TypeError('Failed to fetch')])

      expect(result).toMatchObject({ ok: false, error: { code: 'offline' } })
      expect(calls).toHaveLength(1)
    })

    it('gives up on a server that never answers', async () => {
      const never = (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })

      const result = await parseOrder(INPUT, { fetch: never, timeoutMs: 10 })

      expect(result).toMatchObject({ ok: false, error: { code: 'timeout' } })
    })

    it('does not reject even if a dependency throws', async () => {
      const result = await parseOrder(INPUT, {
        isOnline: () => {
          throw new Error('boom')
        },
      })

      expect(result).toMatchObject({ ok: false, error: { code: 'server_error' } })
    })
  })
})
