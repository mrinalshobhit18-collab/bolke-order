import { describe, expect, it } from 'vitest'
import { normalizeText, sameSize } from '../../src/catalogue/normalize'

describe('normalizeText', () => {
  it('ignores case, punctuation and extra spaces', () => {
    for (const text of ['Parle-G', ' parle  g ', 'PARLE G']) {
      expect(normalizeText(text)).toBe('parle g')
    }
  })

  it('keeps Indic vowel signs and viramas', () => {
    for (const text of ['चीनी', 'சர்க்கரை', 'പഞ്ചസാര']) {
      expect(normalizeText(text)).toBe(text)
    }
  })

  it('treats composed and decomposed forms alike', () => {
    expect(normalizeText('Nescafé')).toBe(normalizeText('Nescafé'))
    // Tamil vowel sign O, as one code point and as two.
    expect(normalizeText('கொ')).toBe(normalizeText('கொ'))
  })

  it('ignores zero-width characters, including old Malayalam chillu spelling', () => {
    expect(normalizeText('chi​ni')).toBe('chini')
    expect(normalizeText('അവല്‍')).toBe(
      normalizeText('അവൽ'),
    )
  })

  it('returns an empty string when there is no letter or digit', () => {
    expect(normalizeText('')).toBe('')
    expect(normalizeText(' -?! ')).toBe('')
  })
})

describe('sameSize', () => {
  it('converts between units of one kind', () => {
    expect(sameSize({ value: 2, unit: 'l' }, { value: 2000, unit: 'ml' })).toBe(true)
    expect(sameSize({ value: 1, unit: 'kg' }, { value: 1000, unit: 'g' })).toBe(true)
  })

  it('never equates weight, volume or counts', () => {
    expect(sameSize({ value: 1, unit: 'kg' }, { value: 1, unit: 'l' })).toBe(false)
    expect(sameSize({ value: 1, unit: 'piece' }, { value: 1, unit: 'packet' })).toBe(false)
  })
})
