import type { Size, Unit } from './types'

const ZERO_WIDTH = /​|‌|‍|⁠|﻿/g

/** Older Malayalam spelling (consonant + virama + ZWJ) and its single-letter form. */
const MALAYALAM_CHILLU: ReadonlyArray<readonly [string, string]> = [
  ['ണ്‍', 'ൺ'],
  ['ന്‍', 'ൻ'],
  ['ര്‍', 'ർ'],
  ['ല്‍', 'ൽ'],
  ['ള്‍', 'ൾ'],
]

/**
 * Form used to compare names and aliases. Preference and override keys are
 * built from it, so changing these rules needs a database migration.
 */
export function normalizeText(text: string): string {
  let result = text
  for (const [sequence, letter] of MALAYALAM_CHILLU) {
    result = result.replaceAll(sequence, letter)
  }
  return (
    result
      .replace(ZERO_WIDTH, '')
      .normalize('NFC')
      .toLowerCase()
      // \p{M} keeps Indic vowel signs and viramas.
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim()
  )
}

type Dimension = 'mass' | 'volume' | 'piece' | 'packet'

const UNIT_BASE: Record<Unit, { dimension: Dimension; factor: number }> = {
  g: { dimension: 'mass', factor: 1 },
  kg: { dimension: 'mass', factor: 1000 },
  ml: { dimension: 'volume', factor: 1 },
  l: { dimension: 'volume', factor: 1000 },
  piece: { dimension: 'piece', factor: 1 },
  packet: { dimension: 'packet', factor: 1 },
}

export function sameSize(a: Size, b: Size): boolean {
  const first = UNIT_BASE[a.unit]
  const second = UNIT_BASE[b.unit]
  return (
    first.dimension === second.dimension &&
    Math.abs(a.value * first.factor - b.value * second.factor) < 1e-6
  )
}
