/**
 * Vercel function: POST /api/parse with { text, lang }. The model key is read
 * only in server functions. Request bodies are never logged: they can hold
 * customer names and phone numbers.
 */
import { MAX_TEXT_LENGTH } from '../src/parser/contract.js'
import type { ApiErrorCode, ParseRequest } from '../src/parser/contract'
import { LANG_CODES } from '../src/shared/languages.js'
import { complete, resolveProvider } from './_llm.js'
import { RESPONSE_SCHEMA, buildMessages } from './_prompt.js'

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  missing_key: 500,
  bad_config: 502,
  rate_limited: 429,
  upstream_timeout: 504,
  invalid_model_output: 502,
  upstream_error: 502,
}

function errorResponse(
  code: ApiErrorCode,
  retryAfterSeconds?: number,
  status: number = STATUS[code],
): Response {
  const headers: Record<string, string> = {}
  if (retryAfterSeconds !== undefined) headers['retry-after'] = String(retryAfterSeconds)
  return Response.json({ error: { code, retryAfterSeconds } }, { status, headers })
}

async function readRequest(request: Request): Promise<ParseRequest | null> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return null
  }
  if (typeof body !== 'object' || body === null) return null
  const { text, lang } = body as { text?: unknown; lang?: unknown }
  const known = LANG_CODES.find((code) => code === lang)
  if (typeof text !== 'string' || text.trim() === '' || text.length > MAX_TEXT_LENGTH) return null
  return known ? { text, lang: known } : null
}

export async function POST(request: Request): Promise<Response> {
  const input = await readRequest(request)
  if (!input) return errorResponse('bad_request')

  const provider = resolveProvider(process.env)
  // A setting that is wrong on this server is a 500, not a provider failure.
  if (!provider.ok) return errorResponse(provider.code, undefined, 500)

  const result = await complete(
    provider.config,
    buildMessages(input.text, input.lang),
    RESPONSE_SCHEMA,
  )
  return result.ok
    ? Response.json(result.value)
    : errorResponse(result.code, result.retryAfterSeconds)
}

/** Sent when the mic opens, to start the function early. It does no other work. */
export function GET(): Response {
  return new Response(null, { status: 204 })
}
