/**
 * The only module that uses the microphone or sends audio. The rest of the app
 * sees `SpeechToText`: it records, and returns a transcript. The speech provider
 * is chosen in api/_stt.ts. A streaming provider can implement the same
 * interface later, and add an `onPartial` option for the live transcript.
 *
 * Logs hold times and sizes only. What was said can hold names and numbers.
 */
import { PARSE_PATH } from '../parser/contract'
import type { LangCode } from '../shared/languages'
import { MAX_RECORDING_MS, TRANSCRIBE_PATH } from './contract'
import type { SpeechApiErrorCode, SpeechError } from './contract'

export type TranscribeResult =
  | { ok: true; transcript: string }
  /** `retry` sends the same audio again. The audio is kept in memory only. */
  | { ok: false; error: SpeechError; retry?: () => Promise<TranscribeResult> }

export interface Recording {
  /** Never rejects. Calling it again returns the same result. */
  stop(): Promise<TranscribeResult>
  /** Releases the microphone and drops any upload. */
  cancel(): void
}

export interface StartOptions {
  lang: LangCode
  /** Recording stopped at the time limit. Call `stop` for the result. */
  onLimit: () => void
}

export type StartResult = { ok: true; recording: Recording } | { ok: false; error: SpeechError }

export interface SpeechToText {
  /** Never rejects. */
  start(options: StartOptions): Promise<StartResult>
  warmUp(): void
}

export interface MicStream {
  getTracks(): Array<{ stop(): void }>
}

export interface Recorder {
  readonly state: string
  readonly mimeType: string
  ondataavailable: ((event: { data: Blob }) => void) | null
  onstop: (() => void) | null
  onerror: (() => void) | null
  start(): void
  stop(): void
}

export interface RecorderConstructor {
  new (stream: MicStream, options: { mimeType: string; audioBitsPerSecond: number }): Recorder
  isTypeSupported(type: string): boolean
}

export interface SpeechDeps {
  /** null means the browser has none. */
  getUserMedia?: ((constraints: { audio: boolean }) => Promise<MicStream>) | null
  Recorder?: RecorderConstructor | null
  fetch?: typeof fetch
  isOnline?: () => boolean
  now?: () => number
  log?: (line: string) => void
}

/** In order of preference. Chrome records WebM and Safari records MP4. */
const RECORDER_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

/** Plenty for speech, and quick to upload on a slow network. */
const BITS_PER_SECOND = 32_000

/** A shorter recording is an accidental tap. */
const MIN_RECORDING_MS = 500

/** Longer than the server function's own limit, with time to upload. */
const UPLOAD_TIMEOUT_MS = 20_000

type PlainErrorCode = Exclude<SpeechError['code'], 'rate_limited'>

const failure = (code: PlainErrorCode): { ok: false; error: SpeechError } => ({
  ok: false,
  error: { code },
})

function micError(error: unknown): PlainErrorCode {
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'mic_denied'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'no_mic'
    case 'NotReadableError':
    case 'AbortError':
      return 'mic_busy'
    default:
      return 'recording_failed'
  }
}

/** Missing on an insecure (plain http) page. */
function browserMic(): SpeechDeps['getUserMedia'] {
  const devices = globalThis.navigator?.mediaDevices
  return devices?.getUserMedia ? (constraints) => devices.getUserMedia(constraints) : null
}

const browserRecorder = (): RecorderConstructor | null =>
  // The browser's class is typed to take a full MediaStream.
  (globalThis.MediaRecorder as unknown as RecorderConstructor | undefined) ?? null

const SERVER_CODES: Partial<Record<SpeechApiErrorCode, PlainErrorCode>> = {
  bad_request: 'bad_request',
  missing_key: 'missing_key',
  bad_config: 'bad_config',
  quota: 'quota',
  audio_rejected: 'audio_rejected',
  upstream_timeout: 'timeout',
}

/** Failures that the same audio may get past. */
const RETRYABLE: readonly SpeechError['code'][] = [
  'offline',
  'timeout',
  'rate_limited',
  'server_error',
]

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

function httpError(status: number, body: Record<string, unknown>): SpeechError {
  const error = isRecord(body.error) ? body.error : {}
  const code = typeof error.code === 'string' ? error.code : ''
  if (status === 429 || code === 'rate_limited') {
    const seconds = error.retryAfterSeconds
    return {
      code: 'rate_limited',
      retryAfterSeconds: typeof seconds === 'number' && seconds >= 0 ? seconds : null,
    }
  }
  const known = Object.hasOwn(SERVER_CODES, code)
    ? SERVER_CODES[code as SpeechApiErrorCode]
    : undefined
  return { code: known ?? (status === 504 ? 'timeout' : 'server_error') }
}

export function createSpeech(deps: SpeechDeps = {}): SpeechToText {
  const now = deps.now ?? (() => performance.now())
  const log = deps.log ?? ((line: string) => console.info(line))
  const isOnline = deps.isOnline ?? (() => globalThis.navigator?.onLine !== false)
  const send: typeof fetch = deps.fetch ?? ((input, init) => globalThis.fetch(input, init))

  async function post(
    audio: Blob,
    lang: LangCode,
    abort: AbortController,
  ): Promise<TranscribeResult> {
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      abort.abort()
    }, UPLOAD_TIMEOUT_MS)
    try {
      const response = await send(`${TRANSCRIBE_PATH}?lang=${lang}`, {
        method: 'POST',
        headers: { 'content-type': audio.type },
        body: audio,
        signal: abort.signal,
      })
      const body = await readJson(response)
      if (timedOut) return failure('timeout')
      if (!response.ok) return { ok: false, error: httpError(response.status, body) }
      if (typeof body.transcript !== 'string') return failure('server_error')
      const transcript = body.transcript.trim()
      return transcript === '' ? failure('no_speech') : { ok: true, transcript }
    } catch {
      return failure(timedOut ? 'timeout' : 'offline')
    } finally {
      clearTimeout(timer)
    }
  }

  function createRecording(
    stream: MicStream,
    recorder: Recorder,
    { lang, onLimit }: StartOptions,
  ): Recording {
    const startedAt = now()
    const chunks: Blob[] = []
    let endedAt: number | null = null
    let limit: ReturnType<typeof setTimeout> | undefined
    let broken = false
    let cancelled = false
    let upload: AbortController | null = null
    let result: Promise<TranscribeResult> | null = null

    let released = false
    /** Turns the microphone off. Safe to call from every path. */
    const release = () => {
      if (released) return
      released = true
      stream.getTracks().forEach((track) => track.stop())
    }

    let finished: () => void = () => {}
    const stopped = new Promise<void>((resolve) => {
      finished = resolve
    })

    /** Ends the recording, once. The data arrives before `stopped` resolves. */
    function end(): void {
      if (endedAt !== null) return
      endedAt = now()
      clearTimeout(limit)
      if (recorder.state === 'inactive') finished()
      else recorder.stop()
    }

    recorder.ondataavailable = ({ data }) => {
      if (data.size > 0) chunks.push(data)
    }
    recorder.onstop = () => {
      release()
      finished()
    }
    recorder.onerror = () => {
      broken = true
      end()
      release()
      finished()
    }

    async function deliver(audio: Blob, seconds: number): Promise<TranscribeResult> {
      if (cancelled) return failure('recording_failed')
      let outcome: TranscribeResult
      if (!isOnline()) {
        outcome = failure('offline')
      } else {
        const sentAt = now()
        upload = new AbortController()
        outcome = await post(audio, lang, upload)
        log(
          `audio ${seconds.toFixed(1)}s ${Math.ceil(audio.size / 1024)}KB, ` +
            `stt ${Math.round(now() - sentAt)}ms`,
        )
      }
      if (outcome.ok || !RETRYABLE.includes(outcome.error.code)) return outcome
      return { ...outcome, retry: () => deliver(audio, seconds) }
    }

    async function complete(): Promise<TranscribeResult> {
      end()
      await stopped
      release()
      if (cancelled || broken) return failure('recording_failed')
      const duration = (endedAt ?? startedAt) - startedAt
      if (duration < MIN_RECORDING_MS) return failure('too_short')
      const audio = new Blob(chunks, { type: recorder.mimeType })
      return audio.size === 0 ? failure('recording_failed') : deliver(audio, duration / 1000)
    }

    recorder.start()
    limit = setTimeout(() => {
      end()
      release()
      onLimit()
    }, MAX_RECORDING_MS)

    return {
      stop: () => (result ??= complete()),
      cancel() {
        cancelled = true
        upload?.abort()
        end()
        release()
      },
    }
  }

  return {
    async start(options) {
      const getUserMedia = deps.getUserMedia === undefined ? browserMic() : deps.getUserMedia
      const Constructor = deps.Recorder === undefined ? browserRecorder() : deps.Recorder
      const mimeType = Constructor
        ? RECORDER_TYPES.find((type) => Constructor.isTypeSupported(type))
        : undefined
      if (!getUserMedia || !Constructor || !mimeType) return failure('unsupported')

      const askedAt = now()
      let stream: MicStream
      try {
        stream = await getUserMedia({ audio: true })
      } catch (error) {
        return failure(micError(error))
      }
      try {
        const recorder = new Constructor(stream, {
          mimeType,
          audioBitsPerSecond: BITS_PER_SECOND,
        })
        const recording = createRecording(stream, recorder, options)
        log(`mic start ${Math.round(now() - askedAt)}ms`)
        return { ok: true, recording }
      } catch {
        stream.getTracks().forEach((track) => track.stop())
        return failure('recording_failed')
      }
    },

    /** Starts both server functions early. Neither request does any other work. */
    warmUp() {
      for (const path of [PARSE_PATH, TRANSCRIBE_PATH]) {
        try {
          void send(path, { method: 'GET', cache: 'no-store' }).catch(() => {})
        } catch {
          // A warm-up must never get in the way of recording.
        }
      }
    },
  }
}
