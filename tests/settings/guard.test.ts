import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The screen language is for display only. It must never reach speech-to-text,
 * the parser or the catalogue. Add a file here only after checking that.
 */
const SCREEN = /uiLang|setUiLang|bolke-order\.uiLang/i
const SPEECH = /shopLang|setShopLang|bolke-order\.shopLang/i

const MAY_USE_SCREEN = [
  'App.tsx',
  'counter/LanguageSettings.tsx',
  'i18n/index.ts',
  'settings/language.ts',
]
const MAY_USE_SPEECH = [
  'counter/LanguageSettings.tsx',
  'counter/useCounter.ts',
  'counter/useVoice.ts',
  'settings/language.ts',
]

const root = fileURLToPath(new URL('../../src/', import.meta.url))
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.(ts|tsx)$/.test(file))
  .map((file) => file.replaceAll('\\', '/'))

const using = (pattern: RegExp) =>
  files.filter((file) => pattern.test(readFileSync(join(root, file), 'utf8'))).sort()

describe('language settings guard', () => {
  it('detects each way of reading or changing a setting', () => {
    expect(SCREEN.test('const lang = uiLang()')).toBe(true)
    expect(SCREEN.test("setUiLang('ta')")).toBe(true)
    expect(SCREEN.test("localStorage.getItem('bolke-order.uiLang')")).toBe(true)
    expect(SPEECH.test('parseOrder({ text, lang: shopLang() })')).toBe(true)
    expect(SPEECH.test('speech.start({ lang, onLimit })')).toBe(false)
  })

  it('uses the screen language only for display', () => {
    expect(using(SCREEN)).toEqual(MAY_USE_SCREEN)
  })

  it('uses the speech language only for speaking and parsing', () => {
    expect(using(SPEECH)).toEqual(MAY_USE_SPEECH)
  })
})
