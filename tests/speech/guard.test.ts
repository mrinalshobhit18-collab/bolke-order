import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** Only speech.ts may touch the microphone or a speech service. */
const FORBIDDEN = [/MediaRecorder/, /getUserMedia/, /SpeechRecognition/, /sarvam\.ai/i]

const breaks = (source: string) => FORBIDDEN.some((pattern) => pattern.test(source))

describe('speech guard', () => {
  it('detects each kind of direct access', () => {
    expect(breaks('new MediaRecorder(stream)')).toBe(true)
    expect(breaks('navigator.mediaDevices.getUserMedia({ audio: true })')).toBe(true)
    expect(breaks('new webkitSpeechRecognition()')).toBe(true)
    expect(breaks("fetch('https://api.sarvam.ai/speech-to-text')")).toBe(true)
    expect(breaks('speech.start({ lang, onLimit })')).toBe(false)
  })

  it('finds none in src/ outside speech/speech.ts', () => {
    const root = fileURLToPath(new URL('../../src/', import.meta.url))
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(ts|tsx)$/.test(file))
      .map((file) => file.replaceAll('\\', '/'))

    expect(files).toContain('speech/speech.ts')
    expect(
      files.filter(
        (file) => file !== 'speech/speech.ts' && breaks(readFileSync(join(root, file), 'utf8')),
      ),
    ).toEqual([])
  })
})
