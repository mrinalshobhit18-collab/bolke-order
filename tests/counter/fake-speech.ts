/** A `SpeechToText` that returns fixed results. No microphone, no network. */
import { vi } from 'vitest'
import type {
  Recording,
  SpeechToText,
  StartOptions,
  StartResult,
  TranscribeResult,
} from '../../src/speech/speech'

export type Spoken = string | TranscribeResult | (() => Promise<TranscribeResult>)

const resultOf = async (spoken: Spoken): Promise<TranscribeResult> => {
  if (typeof spoken === 'string') return { ok: true, transcript: spoken }
  return typeof spoken === 'function' ? spoken() : spoken
}

export function fakeSpeech() {
  /** What each recording hears, in order. */
  const queue: Spoken[] = []
  const recordings: Array<Recording & { options: StartOptions }> = []

  const start = vi.fn(async (options: StartOptions): Promise<StartResult> => {
    const spoken = queue.shift()
    let result: Promise<TranscribeResult> | null = null
    const recording = {
      options,
      stop: vi.fn(() => (result ??= resultOf(spoken ?? ''))),
      cancel: vi.fn(),
    }
    recordings.push(recording)
    return { ok: true, recording }
  })
  const warmUp = vi.fn()
  const speech: SpeechToText = { start, warmUp }
  const hears = (...spoken: Spoken[]) => {
    queue.push(...spoken)
  }

  return { speech, start, warmUp, recordings, hears }
}
