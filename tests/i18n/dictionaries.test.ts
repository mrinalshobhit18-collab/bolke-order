/**
 * Checks the shape and script of each translation. It cannot check meaning: the
 * translations still need native speakers (see docs/TRANSLATIONS.md).
 */
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import en from '../../src/i18n/en.json'
import { LANG_CODES, type LangCode } from '../../src/shared/languages'

type Dictionary = Record<string, string>

const pathOf = (lang: LangCode) =>
  fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url))

const read = (lang: LangCode): Dictionary =>
  existsSync(pathOf(lang))
    ? (JSON.parse(readFileSync(pathOf(lang), 'utf8')) as Dictionary)
    : {}

const TRANSLATED = LANG_CODES.filter((lang) => lang !== 'en')

const SCRIPTS: Record<Exclude<LangCode, 'en'>, RegExp> = {
  hi: /\p{Script=Devanagari}/u,
  bn: /\p{Script=Bengali}/u,
  mr: /\p{Script=Devanagari}/u,
  te: /\p{Script=Telugu}/u,
  ta: /\p{Script=Tamil}/u,
  gu: /\p{Script=Gujarati}/u,
  kn: /\p{Script=Kannada}/u,
  ml: /\p{Script=Malayalam}/u,
  or: /\p{Script=Oriya}/u,
  pa: /\p{Script=Gurmukhi}/u,
}

/** These may have no word to translate. */
const NO_WORDS = new Set([
  'app.title',
  'quantity.size',
  'quantity.packsOf',
  'choice.label',
  'parchi.itemName',
  'parchi.itemAmount',
  'customer.lastDigits',
  'customer.confirm',
  'customer.confirmWithPehchaan',
])

/** A parchi is never a bill or a tax document, in any language. */
const FORBIDDEN_ON_PARCHI: Record<LangCode, string[]> = {
  en: ['bill', 'invoice', 'receipt', 'gst'],
  hi: ['बिल', 'रसीद', 'इनवॉइस', 'चालान', 'जीएसटी'],
  bn: ['বিল', 'রসিদ', 'ইনভয়েস', 'চালান', 'জিএসটি'],
  mr: ['बिल', 'बील', 'पावती', 'इनव्हॉइस', 'जीएसटी'],
  te: ['బిల్', 'రసీదు', 'ఇన్వాయిస్', 'జీఎస్టీ'],
  ta: ['பில்', 'ரசீது', 'விலைப்பட்டியல்', 'ஜிஎஸ்டி'],
  gu: ['બિલ', 'બીલ', 'રસીદ', 'ઇન્વોઇસ', 'જીએસટી'],
  kn: ['ಬಿಲ್', 'ರಸೀದಿ', 'ಇನ್ವಾಯ್ಸ್', 'ಜಿಎಸ್ಟಿ'],
  ml: ['ബിൽ', 'രസീത്', 'ഇൻവോയ്സ്', 'ജിഎസ്ടി'],
  or: ['ବିଲ', 'ରସିଦ', 'ଇନଭଏସ', 'ଜିଏସଟି'],
  pa: ['ਬਿੱਲ', 'ਬਿਲ', 'ਰਸੀਦ', 'ਇਨਵੌਇਸ', 'ਜੀਐਸਟੀ'],
}

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()
const leadingSpaces = (text: string) => text.length - text.trimStart().length

describe.each(TRANSLATED)('%s.json', (lang) => {
  const dictionary = read(lang)
  const entries = Object.entries(en)
  /** The keys whose translation fails `ok`. */
  const failing = (ok: (key: string, value: string, english: string) => boolean) =>
    entries
      .filter(([key, english]) => !ok(key, dictionary[key] ?? '', english))
      .map(([key]) => key)

  it('has the same keys as en.json', () => {
    expect(Object.keys(dictionary).sort()).toEqual(Object.keys(en).sort())
  })

  it('leaves nothing empty', () => {
    expect(failing((_, value) => value.trim() !== '')).toEqual([])
  })

  it('keeps every placeholder', () => {
    expect(
      failing(
        (_, value, english) =>
          placeholders(value).join() === placeholders(english).join(),
      ),
    ).toEqual([])
  })

  it('keeps leading and trailing spaces', () => {
    expect(
      failing(
        (_, value, english) =>
          leadingSpaces(value) === leadingSpaces(english) && value === value.trimEnd(),
      ),
    ).toEqual([])
  })

  it('is written in its own script', () => {
    const script = SCRIPTS[lang as keyof typeof SCRIPTS]
    expect(failing((key, value) => NO_WORDS.has(key) || script.test(value))).toEqual([])
  })

  it('uses digits 0-9 only', () => {
    expect(failing((_, value) => !/\p{Nd}/u.test(value.replace(/[0-9]/g, '')))).toEqual([])
  })

  it('keeps names that are typed or tapped in Latin letters', () => {
    expect(
      failing((_, value, english) =>
        ['WhatsApp', 'Bolke Order', 'Chrome', 'HTTPS', 'localhost'].every(
          (name) => !english.includes(name) || value.includes(name),
        ),
      ),
    ).toEqual([])
  })
})

describe('the parchi', () => {
  it.each(LANG_CODES)('never calls itself a bill or a GST document in %s', (lang) => {
    const dictionary: Dictionary = lang === 'en' ? en : read(lang)
    const written = Object.entries(dictionary)
      .filter(([key]) => key.startsWith('parchi.'))
      .map(([, value]) => value.toLowerCase())

    expect(written.length).toBeGreaterThan(0)
    for (const word of FORBIDDEN_ON_PARCHI[lang]) {
      expect(written.filter((value) => value.includes(word.toLowerCase())), word).toEqual([])
    }
  })
})

describe('language names', () => {
  it('names each language in its own script, once', () => {
    const names = LANG_CODES.map((lang) =>
      lang === 'en' ? (en as Dictionary)['language.self'] : read(lang)['language.self'],
    )

    expect(names.every(Boolean)).toBe(true)
    expect(new Set(names).size).toBe(LANG_CODES.length)
  })
})
