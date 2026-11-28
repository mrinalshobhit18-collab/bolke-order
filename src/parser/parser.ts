/**
 * Turns typed or spoken text into a `ParsedOrder` through the server function.
 * It never reads the catalogue: pass the order to `resolveItems` for that.
 */
import { MAX_TEXT_LENGTH, PARSE_PATH } from './contract'
import type {
  ParseError,
  ParseRequest,
  ParseResult,
  ParsedItem,
  ParsedOrder,
  WireItem,
  WireResponse,
} from './contract'
import { normalizeAmount, normalizePhone, trimPhrase } from './units'
import { validateResponse } from './validate'

export interface ParserDeps {
  fetch?: typeof fetch
  isOnline?: () => boolean
  timeoutMs?: number
}

/** Longer than the server function's own limit, so that its error arrives. */
const DEFAULT_TIMEOUT_MS = 10_000

type Attempt = { ok: true; order: ParsedOrder } | { ok: false; error: ParseError }

const failure = (code: Exclude<ParseError['code'], 'rate_limited'>): Attempt => ({
  ok: false,
  error: { code },
})

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function errorDetails(body: unknown): { code?: unknown; retryAfterSeconds?: unknown } {
  if (typeof body !== 'object' || body === null || !('error' in body)) return {}
  const { error } = body
  return typeof error === 'object' && error !== null ? error : {}
}

function seconds(value: unknown): number | null {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return typeof number === 'number' && Number.isFinite(number) && number >= 0 ? number : null
}

function httpFailure(response: Response, body: unknown): Attempt {
  const { code, retryAfterSeconds } = errorDetails(body)
  if (response.status === 429 || code === 'rate_limited') {
    return {
      ok: false,
      error: {
        code: 'rate_limited',
        retryAfterSeconds:
          seconds(retryAfterSeconds) ?? seconds(response.headers.get('retry-after')),
      },
    }
  }
  switch (code) {
    case 'missing_key':
    case 'bad_config':
    case 'bad_request':
      return failure(code)
    case 'invalid_model_output':
      return failure('invalid_response')
    case 'upstream_timeout':
      return failure('timeout')
    default:
      return failure(response.status === 504 ? 'timeout' : 'server_error')
  }
}

function toParsedItem(item: WireItem): ParsedItem {
  return {
    spokenText: item.spoken_text,
    phrase: trimPhrase(item.phrase),
    ...normalizeAmount(item),
    pricePaise: item.price_rupees === null ? null : Math.round(item.price_rupees * 100),
    confidence: item.confidence,
    proposal: item.matched_product_id === null ? null : { productId: item.matched_product_id },
  }
}

function toParsedOrder(wire: WireResponse, { text, lang }: ParseRequest): ParsedOrder {
  const { name, phone } = wire.customer
  return {
    intent: wire.intent,
    lang,
    transcript: text,
    items: wire.items.map(toParsedItem),
    customer: { name, phone: phone === null ? null : normalizePhone(phone) },
    answer: wire.answer && { text: wire.answer.text, yesNo: wire.answer.yes_no },
    removalReasonHint: wire.intent === 'remove_item' ? wire.removal_reason : null,
  }
}

async function attempt(input: ParseRequest, deps: ParserDeps): Promise<Attempt> {
  const send = deps.fetch ?? globalThis.fetch.bind(globalThis)
  const signal = AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS)

  let response: Response
  let raw: string
  try {
    response = await send(PARSE_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: input.text, lang: input.lang }),
      signal,
    })
    raw = await response.text()
  } catch {
    return failure(signal.aborted ? 'timeout' : 'offline')
  }

  const body = parseJson(raw)
  if (!response.ok) return httpFailure(response, body)

  const checked = validateResponse(body, input.text)
  return checked.ok
    ? { ok: true, order: toParsedOrder(checked.value, input) }
    : failure('invalid_response')
}

const isBrowserOnline = () => globalThis.navigator?.onLine !== false

/** Never rejects. A malformed reply is retried once. */
export async function parseOrder(
  input: ParseRequest,
  deps: ParserDeps = {},
): Promise<ParseResult> {
  const fail = (error: ParseError): ParseResult => ({ ok: false, transcript: input.text, error })
  try {
    if (input.text.trim() === '') {
      const ignored: WireResponse = {
        intent: 'unknown',
        items: [],
        customer: { name: null, phone: null },
        answer: null,
        removal_reason: null,
      }
      return { ok: true, order: toParsedOrder(ignored, input) }
    }
    if (input.text.length > MAX_TEXT_LENGTH) return fail({ code: 'bad_request' })
    if (!(deps.isOnline ?? isBrowserOnline)()) return fail({ code: 'offline' })

    let result = await attempt(input, deps)
    if (!result.ok && result.error.code === 'invalid_response') {
      result = await attempt(input, deps)
    }
    return result.ok ? result : fail(result.error)
  } catch {
    return fail({ code: 'server_error' })
  }
}
