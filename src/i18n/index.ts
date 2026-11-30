/**
 * All screen text comes from here, in the screen language. It never reads the
 * speech language.
 */
import bn from './bn.json'
import en from './en.json'
import gu from './gu.json'
import hi from './hi.json'
import kn from './kn.json'
import ml from './ml.json'
import mr from './mr.json'
import or from './or.json'
import pa from './pa.json'
import ta from './ta.json'
import te from './te.json'
import type { Candidate, Size, Unit } from '../catalogue/types'
import type { LineQuantity } from '../order/types'
import { uiLang } from '../settings/language'
import type { LangCode } from '../shared/languages'

export type MessageKey = keyof typeof en

type Dictionary = Partial<Record<MessageKey, string>>

const DICTIONARIES: Record<LangCode, Dictionary> = {
  hi,
  bn,
  mr,
  te,
  ta,
  gu,
  kn,
  ml,
  or,
  pa,
  en,
}

function fill(text: string, params: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole))
}

/** A missing or empty translation shows the English text. */
export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  return fill(DICTIONARIES[uiLang()][key] || en[key], params)
}

/** A language's own name for itself, whatever the screen language is. */
export const languageName = (lang: LangCode): string =>
  DICTIONARIES[lang]['language.self'] || lang

/** Prices keep digits 0-9 and Indian grouping in every language. */
export function formatPrice(paise: number): string {
  const digits = paise % 100 === 0 ? 0 : 2
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(paise / 100)
}

/** Digits 0-9. A browser without the language falls back to English. */
const locales = (lang: LangCode) => [`${lang}-IN-u-nu-latn`, 'en-IN']

/** One formatter for each language, made when it is first needed. */
function perLanguage<T>(make: (locale: string[]) => T): () => T {
  const made = new Map<LangCode, T>()
  return () => {
    const lang = uiLang()
    const formatter = made.get(lang) ?? make(locales(lang))
    made.set(lang, formatter)
    return formatter
  }
}

/**
 * Some browsers accept a language but have no month names for it, and write
 * "M11". Desktop Chrome does this for Punjabi. The date is then in English.
 */
function dateFormatter(
  locale: string[],
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const formatter = new Intl.DateTimeFormat(locale, options)
  return /\bM\d{1,2}\b/.test(formatter.format(new Date(2026, 10, 29)))
    ? new Intl.DateTimeFormat('en-IN', options)
    : formatter
}

const dateTimeFormat = perLanguage((locale) =>
  dateFormatter(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }),
)

export const formatDateTime = (date: Date): string => dateTimeFormat().format(date)

const dateFormat = perLanguage((locale) =>
  dateFormatter(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
)

export const formatDate = (date: Date): string => dateFormat().format(date)

const choiceFormat = perLanguage(
  (locale) => new Intl.ListFormat(locale, { type: 'disjunction' }),
)

/** "A or B", or "A, B or C". */
export const formatChoices = (choices: readonly string[]): string =>
  choiceFormat().format(choices)

export const unitName = (unit: Unit): string => t(`unit.${unit}`)

export const formatSize = ({ value, unit }: Size): string =>
  t('quantity.size', { value, unit: unitName(unit) })

export const packSizeOf = ({ packSize, unit }: Candidate): string =>
  formatSize({ value: packSize, unit })

export function formatQuantity(candidate: Candidate, quantity: LineQuantity): string {
  return quantity.kind === 'amount'
    ? formatSize(quantity.size)
    : t('quantity.packsOf', { count: quantity.count, size: packSizeOf(candidate) })
}

/** A product name is catalogue data, not screen text. */
export const productName = (candidate: Candidate): string =>
  candidate.localNames[uiLang()] ?? candidate.name
