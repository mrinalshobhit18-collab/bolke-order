/** What is shown follows the screen language, and only the screen language. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Candidate } from '../../src/catalogue/types'
import { formatChoices, formatDate, formatDateTime, formatPrice, productName, t } from '../../src/i18n'
import ta from '../../src/i18n/ta.json'
import { setShopLang, setUiLang } from '../../src/settings/language'
import { LANG_CODES } from '../../src/shared/languages'

const WHEN = new Date(2026, 10, 29, 21, 5)

const candidate = (localNames: Candidate['localNames']) =>
  ({ name: 'Sugar', localNames }) as Candidate

afterEach(() => {
  setUiLang('en')
  setShopLang('hi')
  vi.doUnmock('../../src/i18n/ta.json')
})

describe('screen text', () => {
  it('is English by default, although the speech language is Hindi', () => {
    expect(t('input.add')).toBe('Add items')
  })

  it('follows the screen language', () => {
    setUiLang('ta')

    expect(t('input.add')).toBe(ta['input.add'])
    expect(t('input.add')).not.toBe('Add items')
  })

  it('ignores the speech language', () => {
    for (const lang of LANG_CODES) {
      setShopLang(lang)
      expect(t('input.add'), lang).toBe('Add items')
    }
  })

  it('fills in placeholders in every language', () => {
    for (const lang of LANG_CODES) {
      setUiLang(lang)
      const text = t('quantity.packsOf', { count: 3, size: 'SIZE' })
      expect(text, lang).toContain('3')
      expect(text, lang).toContain('SIZE')
      expect(text, lang).not.toMatch(/[{}]/)
    }
  })
})

describe('a translation with a gap', () => {
  it('shows English for a missing or empty entry', async () => {
    vi.resetModules()
    vi.doMock('../../src/i18n/ta.json', () => {
      const gappy: Record<string, string> = { ...ta, 'input.retry': '' }
      delete gappy['input.add']
      return { default: gappy }
    })
    const settings = await import('../../src/settings/language')
    const i18n = await import('../../src/i18n')
    settings.setUiLang('ta')

    expect(i18n.t('input.add')).toBe('Add items')
    expect(i18n.t('input.retry')).toBe('Retry')
    expect(i18n.t('card.remove')).toBe(ta['card.remove'])
  })
})

describe('a browser with a language but no month names', () => {
  /** What Chrome does for Punjabi: it accepts the locale and writes "M11". */
  it('writes the whole date in English instead', async () => {
    const Real = Intl.DateTimeFormat
    vi.stubGlobal('Intl', {
      ...Object.fromEntries(
        Object.getOwnPropertyNames(Intl).map((name) => [name, Reflect.get(Intl, name)]),
      ),
      DateTimeFormat: function (locale: string[], options: Intl.DateTimeFormatOptions) {
        if (!locale[0]!.startsWith('pa')) return new Real(locale, options)
        return { format: (date: Date) => `2026 M${date.getMonth() + 1} 29` }
      },
    })
    vi.resetModules()
    const settings = await import('../../src/settings/language')
    const i18n = await import('../../src/i18n')
    settings.setUiLang('pa')

    expect(i18n.formatDate(WHEN)).toBe('29 Nov 2026')
    expect(i18n.formatDateTime(WHEN)).toMatch(/^29 Nov 2026, 9:05\s?pm$/i)
    vi.unstubAllGlobals()
  })
})

describe('product names', () => {
  const sugar = candidate({ en: 'Sugar', hi: 'चीनी', ta: 'சர்க்கரை' })

  it('follow the screen language, not the speech language', () => {
    expect(productName(sugar)).toBe('Sugar')

    setShopLang('ta')
    expect(productName(sugar)).toBe('Sugar')

    setUiLang('hi')
    expect(productName(sugar)).toBe('चीनी')
  })

  it('fall back to the stored name', () => {
    setUiLang('bn')

    expect(productName(candidate({ hi: 'Vim bar' }))).toBe('Sugar')
  })
})

describe('dates, lists and prices', () => {
  it('writes the date and the list in the screen language, with digits 0-9', () => {
    const english = formatDate(WHEN)
    setUiLang('hi')

    expect(formatDate(WHEN)).not.toBe(english)
    expect(formatDate(WHEN)).toMatch(/\p{Script=Devanagari}/u)
    expect(formatDateTime(WHEN)).toContain('2026')
    expect(formatChoices(['A', 'B'])).toBe('A या B')
  })

  it.each(LANG_CODES)('keeps digits 0-9 in %s', (lang) => {
    setUiLang(lang)

    for (const written of [formatDate(WHEN), formatDateTime(WHEN)]) {
      expect(written).toContain('29')
      expect(written).toContain('2026')
      expect(written.replace(/[0-9]/g, '')).not.toMatch(/\p{Nd}/u)
    }
  })

  it.each(LANG_CODES)('writes prices the same way in %s', (lang) => {
    setUiLang(lang)

    expect(formatPrice(13_501_125)).toBe('₹1,35,011.25')
    expect(formatPrice(4500)).toBe('₹45')
  })
})
