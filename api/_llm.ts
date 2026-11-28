/**
 * The only module that knows about model providers. Both speak the
 * OpenAI-compatible chat completions API, so changing the environment is enough
 * to switch between them.
 */
import type { ApiErrorCode } from '../src/parser/contract'

export type Env = Record<string, string | undefined>

interface Preset {
  baseUrl: string
  model: string | null
  /** The environment variable holding the key. */
  keyEnv: string
  /** True if the provider enforces a JSON schema strictly. */
  strictSchema: boolean
  extraBody: Record<string, unknown>
}

const PRESETS: Record<string, Preset> = {
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b',
    keyEnv: 'GROQ_API_KEY',
    strictSchema: true,
    // Short reasoning keeps replies fast and uses less of the token quota.
    extraBody: { reasoning_effort: 'low', include_reasoning: false },
  },
  // Not yet tried against the live service. LLM_MODEL must be set.
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: null,
    keyEnv: 'GEMINI_API_KEY',
    strictSchema: false,
    extraBody: {},
  },
}

export interface ProviderConfig {
  baseUrl: string
  model: string
  apiKey: string
  strictSchema: boolean
  extraBody: Record<string, unknown>
}

export type ProviderResolution =
  | { ok: true; config: ProviderConfig }
  | { ok: false; code: 'missing_key' | 'bad_config' }

export function resolveProvider(env: Env): ProviderResolution {
  const name = env.LLM_PROVIDER?.trim() || 'groq'
  const preset = Object.hasOwn(PRESETS, name) ? PRESETS[name] : undefined
  const model = env.LLM_MODEL?.trim() || preset?.model
  if (!preset || !model) return { ok: false, code: 'bad_config' }

  const apiKey = env[preset.keyEnv]?.trim()
  if (!apiKey) return { ok: false, code: 'missing_key' }

  const { baseUrl, strictSchema, extraBody } = preset
  return { ok: true, config: { baseUrl, model, apiKey, strictSchema, extraBody } }
}

export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export type Completion =
  /** `value` is parsed JSON that has not been validated. */
  | { ok: true; value: unknown }
  | { ok: false; code: ApiErrorCode; retryAfterSeconds?: number }

/** Shorter than the app's own limit. */
const TIMEOUT_MS = 8_000

const SCHEMA_FAILURE = /does not match the expected schema|failed to generate json|json_validate/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function replyContent(body: unknown): string | null {
  if (!isRecord(body) || !Array.isArray(body.choices)) return null
  const choice: unknown = body.choices[0]
  if (!isRecord(choice) || !isRecord(choice.message)) return null
  const { content } = choice.message
  return typeof content === 'string' ? content : null
}

/** Provider error text is inspected here but never passed on. */
async function providerError(response: Response): Promise<Completion> {
  const { status } = response
  if (status === 429) {
    const header = response.headers.get('retry-after')
    const retryAfter = header === null ? Number.NaN : Number(header)
    return Number.isFinite(retryAfter)
      ? { ok: false, code: 'rate_limited', retryAfterSeconds: Math.ceil(retryAfter) }
      : { ok: false, code: 'rate_limited' }
  }
  // A bad key, or a model that does not exist or has been retired.
  if (status === 401 || status === 403 || status === 404) return { ok: false, code: 'bad_config' }
  if (status === 400 && SCHEMA_FAILURE.test(await response.text())) {
    return { ok: false, code: 'invalid_model_output' }
  }
  return { ok: false, code: 'upstream_error' }
}

/** One request, with no retry. */
export async function complete(
  config: ProviderConfig,
  messages: readonly Message[],
  schema: object,
): Promise<Completion> {
  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: 0,
        response_format: config.strictSchema
          ? { type: 'json_schema', json_schema: { name: 'parsed_order', strict: true, schema } }
          : { type: 'json_object' },
        ...config.extraBody,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) return await providerError(response)

    const body: unknown = await response.json()
    const content = replyContent(body)
    if (content === null) return { ok: false, code: 'invalid_model_output' }
    try {
      const value: unknown = JSON.parse(content)
      return { ok: true, value }
    } catch {
      return { ok: false, code: 'invalid_model_output' }
    }
  } catch (error) {
    const timedOut = isRecord(error) && error.name === 'TimeoutError'
    return { ok: false, code: timedOut ? 'upstream_timeout' : 'upstream_error' }
  }
}
