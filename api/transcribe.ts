/**
 * Vercel function: POST /api/transcribe?lang=hi with the recording as the body.
 * The speech key is read only in server functions. Neither the audio nor the
 * transcript is logged or stored: they can hold names and phone numbers.
 */
import { AUDIO_TYPES, MAX_AUDIO_BYTES } from '../src/speech/contract.js'
import type { SpeechApiErrorCode } from '../src/speech/contract'
import { LANG_CODES } from '../src/shared/languages.js'
import { resolveStt, transcribe } from './_stt.js'

const STATUS: Record<SpeechApiErrorCode, number> = {
  bad_request: 400,
  missing_key: 500,
  bad_config: 502,
  quota: 502,
  rate_limited: 429,
  audio_rejected: 422,
  upstream_timeout: 504,
  upstream_error: 502,
}

function errorResponse(
  code: SpeechApiErrorCode,
  retryAfterSeconds?: number,
  status: number = STATUS[code],
): Response {
  const headers: Record<string, string> = {}
  if (retryAfterSeconds !== undefined) headers['retry-after'] = String(retryAfterSeconds)
  return Response.json({ error: { code, retryAfterSeconds } }, { status, headers })
}

/** The MIME type without parameters such as `;codecs=opus`. */
function audioType(request: Request) {
  const type = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  return AUDIO_TYPES.find((known) => known === type)
}

export async function POST(request: Request): Promise<Response> {
  const wanted = new URL(request.url).searchParams.get('lang')
  const lang = LANG_CODES.find((code) => code === wanted)
  const type = audioType(request)
  if (!lang || !type) return errorResponse('bad_request')

  let bytes: ArrayBuffer
  try {
    bytes = await request.arrayBuffer()
  } catch {
    return errorResponse('bad_request')
  }
  if (bytes.byteLength === 0) return errorResponse('bad_request')
  if (bytes.byteLength > MAX_AUDIO_BYTES) return errorResponse('bad_request', undefined, 413)

  const setup = resolveStt(process.env)
  if (!setup.ok) return errorResponse(setup.code)

  const result = await transcribe(setup.apiKey, { bytes, type, lang })
  return result.ok
    ? Response.json({ transcript: result.transcript })
    : errorResponse(result.code, result.retryAfterSeconds)
}

/** Sent when the mic opens, to start the function early. It does no other work. */
export function GET(): Response {
  return new Response(null, { status: 204 })
}
