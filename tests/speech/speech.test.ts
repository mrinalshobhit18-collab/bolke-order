/** The speech module, with a fake mic, recorder and server. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_RECORDING_MS } from '../../src/speech/contract'
import { createSpeech } from '../../src/speech/speech'
import type {
  Recorder,
  RecorderConstructor,
  Recording,
  SpeechDeps,
  TranscribeResult,
} from '../../src/speech/speech'
import { fakeFetch, jsonResponse } from '../parser/helpers'

const WEBM = 'audio/webm;codecs=opus'

function fakeMic() {
  const track = { stop: vi.fn() }
  return {
    track,
    getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })),
  }
}

interface RecorderSetup {
  supported?: string[]
  /** What the recorder hands over when it stops. */
  data?: string
  failStart?: boolean
}

function fakeRecorder({ supported = [WEBM], data = 'sound', failStart }: RecorderSetup = {}) {
  const made: FakeRecorder[] = []
  class FakeRecorder implements Recorder {
    static isTypeSupported = (type: string) => supported.includes(type)
    state = 'inactive'
    mimeType: string
    bitRate: number
    ondataavailable: Recorder['ondataavailable'] = null
    onstop: Recorder['onstop'] = null
    onerror: Recorder['onerror'] = null
    constructor(_stream: unknown, options: { mimeType: string; audioBitsPerSecond: number }) {
      this.mimeType = options.mimeType
      this.bitRate = options.audioBitsPerSecond
      made.push(this)
    }
    start() {
      if (failStart) throw new Error('cannot record')
      this.state = 'recording'
    }
    stop() {
      if (this.state === 'inactive') throw new Error('not recording')
      this.state = 'inactive'
      // As in a browser, both events arrive after `stop` returns.
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob([data], { type: this.mimeType }) })
        this.onstop?.()
      })
    }
  }
  return { Recorder: FakeRecorder satisfies RecorderConstructor, made }
}

const heard = (transcript = 'ek kilo chini') => jsonResponse({ transcript })

const failed = (status: number, code: string, extra: object = {}) =>
  jsonResponse({ error: { code, ...extra } }, status)

interface Setup extends RecorderSetup {
  replies?: Array<Response | Error>
  deps?: SpeechDeps
}

function setup({ replies = [heard()], deps = {}, ...recorderSetup }: Setup = {}) {
  const mic = fakeMic()
  const recorder = fakeRecorder(recorderSetup)
  const server = fakeFetch(...replies)
  const lines: string[] = []
  const clock = { time: 1_000 }
  const speech = createSpeech({
    getUserMedia: mic.getUserMedia,
    Recorder: recorder.Recorder,
    fetch: server.fetch,
    isOnline: () => true,
    now: () => clock.time,
    log: (line) => lines.push(line),
    ...deps,
  })
  const onLimit = vi.fn()

  async function start(): Promise<Recording> {
    const result = await speech.start({ lang: 'hi', onLimit })
    if (!result.ok) throw new Error(result.error.code)
    return result.recording
  }

  /** Records for `ms`, then stops. */
  async function record(ms = 3_000): Promise<TranscribeResult> {
    const recording = await start()
    clock.time += ms
    return recording.stop()
  }

  return { speech, mic, recorder, server, lines, clock, onLimit, start, record }
}

const errorOf = (result: TranscribeResult) => (result.ok ? null : result.error)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('recording', () => {
  it('sends what was recorded and returns the transcript', async () => {
    const app = setup()

    expect(await app.record()).toEqual({ ok: true, transcript: 'ek kilo chini' })

    expect(app.mic.getUserMedia).toHaveBeenCalledWith({ audio: true })
    expect(app.server.calls).toHaveLength(1)
    const [call] = app.server.calls
    expect(call?.url).toBe('/api/transcribe?lang=hi')
    expect(call?.init?.method).toBe('POST')
    expect(new Headers(call?.init?.headers).get('content-type')).toBe(WEBM)
    const body = call?.init?.body
    expect(body instanceof Blob && (await body.text())).toBe('sound')
  })

  it.each([
    [['audio/webm', 'audio/mp4'], 'audio/webm'],
    [['audio/mp4'], 'audio/mp4'],
    [['audio/ogg;codecs=opus'], 'audio/ogg;codecs=opus'],
  ])('picks a type from %s', async (supported, chosen) => {
    const app = setup({ supported })

    await app.record()

    expect(app.recorder.made[0]).toMatchObject({ mimeType: chosen, bitRate: 32_000 })
  })

  it('releases the microphone after stopping', async () => {
    const app = setup()

    await app.record()

    expect(app.mic.track.stop).toHaveBeenCalledOnce()
  })

  it('uploads once when stopped twice', async () => {
    const app = setup()
    const recording = await app.start()
    app.clock.time += 2_000

    const [first, second] = await Promise.all([recording.stop(), recording.stop()])

    expect(second).toEqual(first)
    expect(app.server.calls).toHaveLength(1)
  })

  it('does not upload a tap that was too short', async () => {
    const app = setup()

    expect(errorOf(await app.record(300))).toEqual({ code: 'too_short' })
    expect(app.server.calls).toHaveLength(0)
    expect(app.mic.track.stop).toHaveBeenCalled()
  })

  it('reports a recording with no data', async () => {
    const app = setup({ data: '' })

    expect(errorOf(await app.record())).toEqual({ code: 'recording_failed' })
    expect(app.server.calls).toHaveLength(0)
  })

  it('stops by itself at the time limit, and still sends the audio', async () => {
    const app = setup()
    const recording = await app.start()

    vi.advanceTimersByTime(MAX_RECORDING_MS - 1)
    expect(app.onLimit).not.toHaveBeenCalled()
    app.clock.time += MAX_RECORDING_MS
    vi.advanceTimersByTime(1)

    expect(app.onLimit).toHaveBeenCalledOnce()
    expect(app.recorder.made[0]?.state).toBe('inactive')
    expect(app.mic.track.stop).toHaveBeenCalled()
    expect(await recording.stop()).toMatchObject({ ok: true })
    expect(app.server.calls).toHaveLength(1)
  })

  it('does not call the limit after an ordinary stop', async () => {
    const app = setup()

    await app.record()
    vi.advanceTimersByTime(MAX_RECORDING_MS * 2)

    expect(app.onLimit).not.toHaveBeenCalled()
  })

  it('releases the microphone and sends nothing when cancelled', async () => {
    const app = setup()
    const recording = await app.start()

    recording.cancel()
    vi.advanceTimersByTime(MAX_RECORDING_MS)

    expect(app.mic.track.stop).toHaveBeenCalled()
    expect(app.onLimit).not.toHaveBeenCalled()
    expect((await recording.stop()).ok).toBe(false)
    expect(app.server.calls).toHaveLength(0)
  })

  it('aborts an upload that is cancelled', async () => {
    let signal: AbortSignal | undefined
    const app = setup({
      deps: {
        fetch: (_input, init) =>
          new Promise((_resolve, reject) => {
            signal = init?.signal ?? undefined
            signal?.addEventListener('abort', () => reject(new Error('aborted')))
          }),
      },
    })
    const recording = await app.start()
    app.clock.time += 2_000
    const result = recording.stop()
    await vi.waitFor(() => expect(signal).toBeDefined())

    recording.cancel()

    expect(signal?.aborted).toBe(true)
    expect((await result).ok).toBe(false)
  })
})

describe('microphone problems', () => {
  it.each([
    ['no getUserMedia, as on an insecure page', { getUserMedia: null }],
    ['no recorder', { Recorder: null }],
  ])('reports %s as unsupported', async (_label, deps) => {
    const app = setup({ deps })

    expect(await app.speech.start({ lang: 'hi', onLimit: () => {} })).toEqual({
      ok: false,
      error: { code: 'unsupported' },
    })
  })

  it('reports a browser with no usable type as unsupported', async () => {
    const app = setup({ supported: [] })

    expect(await app.speech.start({ lang: 'hi', onLimit: () => {} })).toEqual({
      ok: false,
      error: { code: 'unsupported' },
    })
    expect(app.mic.getUserMedia).not.toHaveBeenCalled()
  })

  it.each([
    ['NotAllowedError', 'mic_denied'],
    ['SecurityError', 'mic_denied'],
    ['NotFoundError', 'no_mic'],
    ['NotReadableError', 'mic_busy'],
    ['AbortError', 'mic_busy'],
    ['TypeError', 'recording_failed'],
  ])('maps %s to %s', async (name, code) => {
    const app = setup({
      deps: { getUserMedia: () => Promise.reject(new DOMException('no', name)) },
    })

    expect(await app.speech.start({ lang: 'hi', onLimit: () => {} })).toEqual({
      ok: false,
      error: { code },
    })
  })

  it('releases the microphone if the recorder cannot start', async () => {
    const app = setup({ failStart: true })

    expect(await app.speech.start({ lang: 'hi', onLimit: () => {} })).toEqual({
      ok: false,
      error: { code: 'recording_failed' },
    })
    expect(app.mic.track.stop).toHaveBeenCalled()
  })

  it('reports a recorder that fails while listening', async () => {
    const app = setup()
    const recording = await app.start()
    app.clock.time += 2_000

    app.recorder.made[0]?.onerror?.()

    expect(errorOf(await recording.stop())).toEqual({ code: 'recording_failed' })
    expect(app.mic.track.stop).toHaveBeenCalled()
  })
})

describe('server errors', () => {
  it.each<[string, Response | Error, string]>([
    ['a missing key', failed(500, 'missing_key'), 'missing_key'],
    ['a bad setup', failed(502, 'bad_config'), 'bad_config'],
    ['no credits', failed(502, 'quota'), 'quota'],
    ['unusable audio', failed(422, 'audio_rejected'), 'audio_rejected'],
    ['a bad request', failed(413, 'bad_request'), 'bad_request'],
    ['a reply with no speech', heard('   '), 'no_speech'],
  ])('reports %s with no retry', async (_label, reply, code) => {
    const app = setup({ replies: [reply] })

    const result = await app.record()

    expect(errorOf(result)).toEqual({ code })
    expect(!result.ok && result.retry).toBeFalsy()
  })

  it.each<[string, Response | Error, string]>([
    ['a provider timeout', failed(504, 'upstream_timeout'), 'timeout'],
    ['a gateway timeout page', new Response('<html>', { status: 504 }), 'timeout'],
    ['a provider failure', failed(502, 'upstream_error'), 'server_error'],
    ['a reply with no transcript', jsonResponse({ ok: true }), 'server_error'],
    ['an app shell instead of JSON', new Response('<html>'), 'server_error'],
    ['a network failure', new TypeError('Failed to fetch'), 'offline'],
  ])('reports %s with a retry', async (_label, reply, code) => {
    const app = setup({ replies: [reply] })

    const result = await app.record()

    expect(errorOf(result)).toEqual({ code })
    expect(!result.ok && result.retry).toBeTypeOf('function')
  })

  it.each([
    [{ retryAfterSeconds: 7 }, 7],
    [{}, null],
  ])('says how long to wait when rate limited: %j', async (extra, retryAfterSeconds) => {
    const app = setup({ replies: [failed(429, 'rate_limited', extra)] })

    expect(errorOf(await app.record())).toEqual({ code: 'rate_limited', retryAfterSeconds })
  })

  it('does not send while offline, and can send later', async () => {
    let online = false
    const app = setup({ deps: { isOnline: () => online } })

    const result = await app.record()
    expect(errorOf(result)).toEqual({ code: 'offline' })
    expect(app.server.calls).toHaveLength(0)

    online = true
    expect(!result.ok && (await result.retry?.())).toMatchObject({ ok: true })
    expect(app.server.calls).toHaveLength(1)
  })

  it('sends the same audio again on retry, without using the mic', async () => {
    const app = setup({ replies: [failed(502, 'upstream_error'), heard('do Parle-G')] })

    const first = await app.record()
    const second = !first.ok ? await first.retry?.() : undefined

    expect(second).toEqual({ ok: true, transcript: 'do Parle-G' })
    expect(app.server.calls[1]?.init?.body).toBe(app.server.calls[0]?.init?.body)
    expect(app.mic.getUserMedia).toHaveBeenCalledOnce()
  })

  it('gives up on a server that does not answer', async () => {
    const app = setup({
      deps: {
        fetch: (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
          }),
      },
    })

    const result = app.record()
    await vi.advanceTimersByTimeAsync(20_000)

    expect(errorOf(await result)).toEqual({ code: 'timeout' })
  })
})

describe('warm-up and logs', () => {
  it('asks both functions to start, with no body', () => {
    const app = setup({ replies: [new Response(null, { status: 204 })] })

    app.speech.warmUp()

    expect(app.server.calls.map((call) => [call.url, call.init?.method])).toEqual([
      ['/api/parse', 'GET'],
      ['/api/transcribe', 'GET'],
    ])
    expect(app.server.calls.every((call) => call.init?.body === undefined)).toBe(true)
  })

  it('ignores a failed warm-up', async () => {
    const app = setup({ replies: [new TypeError('offline')] })

    expect(() => app.speech.warmUp()).not.toThrow()
    await Promise.resolve()
  })

  it('logs times and sizes, never what was said', async () => {
    const app = setup({ replies: [heard('Sharma ji 9876543210')] })

    await app.record(3_000)

    expect(app.lines).toEqual([
      expect.stringMatching(/^mic start \d+ms$/),
      expect.stringMatching(/^audio 3\.0s \d+KB, stt \d+ms$/),
    ])
    expect(app.lines.join()).not.toContain('Sharma')
  })
})
