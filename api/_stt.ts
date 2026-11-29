/**
 * The only module that knows about the speech-to-text provider (Sarvam).
 * The app sees only `SpeechApiErrorCode`, so changing provider happens here.
 */
import type { AudioType, SpeechApiErrorCode } from '../src/speech/contract'
import type { LangCode } from '../src/shared/languages'
import type { Env } from './_llm'

const ENDPOINT = 'https://api.sarvam.ai/speech-to-text'

/** To fall back, change this to 'saaras:v3'. */
export const STT_MODEL = 'saaras:v4'

/** English words in Latin script, Indian-language words in their own script. */
const MODE = 'codemix'

/** Below the server's shutdown limit, so that a request in progress can finish. */
const TIMEOUT_MS = 8_000

const EXTENSIONS: Record<AudioType, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
}

/** Sarvam writes Odia as `od`. Every other code matches the app's. */
const localeOf = (lang: LangCode) => `${lang === 'or' ? 'od' : lang}-IN`

export interface Audio {
  bytes: ArrayBuffer
  type: AudioType
  lang: LangCode
}

export type Transcription =
  | { ok: true; transcript: string }
  | { ok: false; code: SpeechApiErrorCode; retryAfterSeconds?: number }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json()
    return isRecord(body) ? body : {}
  } catch {
    return {}
  }
}

/**
 * Mapped mainly by status: Sarvam's own pages disagree on the code strings.
 * Its messages are never passed on.
 */
async function providerError(response: Response): Promise<Transcription> {
  const { status } = response
  const body = await readJson(response)
  const code = isRecord(body.error) ? body.error.code : undefined
  const fail = (reason: SpeechApiErrorCode): Transcription => ({ ok: false, code: reason })

  if (status === 402 || code === 'seat_budget_exhausted_error') return fail('quota')
  if (status === 429) {
    const header = response.headers.get('retry-after')
    const retryAfter = header === null ? Number.NaN : Number(header)
    return Number.isFinite(retryAfter)
      ? { ok: false, code: 'rate_limited', retryAfterSeconds: Math.ceil(retryAfter) }
      : fail('rate_limited')
  }
  if (status === 401 || status === 403 || status === 404) return fail('bad_config')
  // An unsupported model is reported as `{ detail }`.
  if (status === 400 && body.detail !== undefined) return fail('bad_config')
  if (status === 400 || status === 422) return fail('audio_rejected')
  return fail('upstream_error')
}

export type SttResolution =
  | { ok: true; apiKey: string }
  | { ok: false; code: 'missing_key' }

export function resolveStt(env: Env): SttResolution {
  const apiKey = env.SARVAM_API_KEY?.trim()
  return apiKey ? { ok: true, apiKey } : { ok: false, code: 'missing_key' }
}

/** One request, with no retry. */
export async function transcribe(apiKey: string, audio: Audio): Promise<Transcription> {
  const form = new FormData()
  const file = new Blob([audio.bytes], { type: audio.type })
  form.append('file', file, `audio.${EXTENSIONS[audio.type]}`)
  form.append('model', STT_MODEL)
  form.append('mode', MODE)
  form.append('language_code', localeOf(audio.lang))

  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      // No content type: fetch adds the multipart one with its boundary.
      headers: { 'api-subscription-key': apiKey },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) return await providerError(response)

    const { transcript } = await readJson(response)
    return typeof transcript === 'string'
      ? { ok: true, transcript: transcript.trim() }
      : { ok: false, code: 'upstream_error' }
  } catch (error) {
    const timedOut = isRecord(error) && error.name === 'TimeoutError'
    return { ok: false, code: timedOut ? 'upstream_timeout' : 'upstream_error' }
  }
}
