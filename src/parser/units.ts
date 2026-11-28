import { normalizeText } from '../catalogue/normalize'
import type { Unit } from '../catalogue/types'
import type { ParsedItem, WireItem } from './contract'

export type Amount = Pick<ParsedItem, 'measure' | 'count' | 'countUnit' | 'unrecognizedUnit'>

/**
 * A weight or volume becomes a `measure`. Everything else is a count, so that
 * "do packet" can never be read as a pack size of two packets.
 */
export function normalizeAmount({
  quantity,
  unit,
  count,
}: Pick<WireItem, 'quantity' | 'unit' | 'count'>): Amount {
  const amount: Amount = { measure: null, count: null, countUnit: null, unrecognizedUnit: false }
  switch (unit) {
    case 'g':
    case 'kg':
    case 'ml':
    case 'l':
      return { ...amount, measure: quantity === null ? null : { value: quantity, unit }, count }
    case 'piece':
    case 'packet':
      return { ...amount, count: quantity, countUnit: unit }
    case 'dozen':
      return { ...amount, count: (quantity ?? 1) * 12, countUnit: 'piece' }
    case 'other':
      return { ...amount, count: quantity, unrecognizedUnit: true }
    case null:
      return { ...amount, count: quantity }
  }
}

/** Words such as "Safola wala" that are not part of a product's name. */
const TRAILING_PARTICLES = new Set(
  ['wala', 'wale', 'wali', 'waala', 'वाला', 'वाले', 'वाली'].map(normalizeText),
)

/** Removes only trailing particles, and never empties the phrase. */
export function trimPhrase(phrase: string): string {
  const words = phrase.trim().split(/\s+/)
  while (words.length > 1 && TRAILING_PARTICLES.has(normalizeText(words.at(-1) ?? ''))) {
    words.pop()
  }
  return words.join(' ')
}

/** The code point of zero in each Indic script the app supports. */
const INDIC_ZEROS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66]

function toAsciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0) ?? 0
    const zero = INDIC_ZEROS.find((start) => code >= start && code <= start + 9)
    return zero === undefined ? digit : String(code - zero)
  })
}

/** A 10-digit mobile number, or null. It never guesses missing digits. */
export function normalizePhone(raw: string): string | null {
  const digits = toAsciiDigits(raw)
    .replace(/[\s\-().]/g, '')
    .replace(/^\+91/, '')
  return /^[0-9]{10}$/.test(digits) ? digits : null
}

type Dimension = 'mass' | 'volume' | 'piece' | 'packet'

const UNIT_SCALE: Record<Unit, { dimension: Dimension; factor: number }> = {
  g: { dimension: 'mass', factor: 1 },
  kg: { dimension: 'mass', factor: 1000 },
  ml: { dimension: 'volume', factor: 1 },
  l: { dimension: 'volume', factor: 1000 },
  piece: { dimension: 'piece', factor: 1 },
  packet: { dimension: 'packet', factor: 1 },
}

export function sameDimension(a: Unit, b: Unit): boolean {
  return UNIT_SCALE[a].dimension === UNIT_SCALE[b].dimension
}

/** The value in grams or millilitres. Counts are returned unchanged. */
export function toBaseValue(value: number, unit: Unit): number {
  return value * UNIT_SCALE[unit].factor
}
