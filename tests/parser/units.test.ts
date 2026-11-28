import { describe, expect, it } from 'vitest'
import { normalizeText } from '../../src/catalogue/normalize'
import { SEED_PRODUCTS } from '../../src/catalogue/seed/products'
import { productNames } from '../../src/catalogue/validate'
import {
  normalizeAmount,
  normalizePhone,
  sameDimension,
  trimPhrase,
} from '../../src/parser/units'

describe('amounts', () => {
  const none = { measure: null, count: null, countUnit: null, unrecognizedUnit: false }

  it.each(['g', 'kg', 'ml', 'l'] as const)('treats %s as a measure', (unit) => {
    expect(normalizeAmount({ quantity: 2, unit, count: null })).toEqual({
      ...none,
      measure: { value: 2, unit },
    })
  })

  it('keeps a count beside a measure', () => {
    expect(normalizeAmount({ quantity: 2, unit: 'l', count: 3 })).toEqual({
      ...none,
      measure: { value: 2, unit: 'l' },
      count: 3,
    })
  })

  it.each(['piece', 'packet'] as const)('treats %s as a count, never a size', (unit) => {
    expect(normalizeAmount({ quantity: 2, unit, count: null })).toEqual({
      ...none,
      count: 2,
      countUnit: unit,
    })
  })

  it('turns dozens into pieces', () => {
    expect(normalizeAmount({ quantity: 2, unit: 'dozen', count: null })).toMatchObject({
      count: 24,
      countUnit: 'piece',
    })
    expect(normalizeAmount({ quantity: null, unit: 'dozen', count: null }).count).toBe(12)
  })

  it('treats a bare number as a count', () => {
    expect(normalizeAmount({ quantity: 2, unit: null, count: null })).toEqual({ ...none, count: 2 })
  })

  it('does not guess an unknown unit', () => {
    expect(normalizeAmount({ quantity: 1, unit: 'other', count: null })).toEqual({
      ...none,
      count: 1,
      unrecognizedUnit: true,
    })
  })

  it('knows which units compare', () => {
    expect(sameDimension('g', 'kg')).toBe(true)
    expect(sameDimension('ml', 'l')).toBe(true)
    expect(sameDimension('kg', 'l')).toBe(false)
    expect(sameDimension('piece', 'packet')).toBe(false)
  })
})

describe('phrase trimming', () => {
  it.each([
    ['Safola wala', 'Safola'],
    ['Safola Wali', 'Safola'],
    ['chini wale', 'chini'],
    ['सफोला वाला', 'सफोला'],
    ['Safola', 'Safola'],
    ['wala', 'wala'],
    ['wala sabun', 'wala sabun'],
  ])('%s -> %s', (input, output) => {
    expect(trimPhrase(input)).toBe(output)
  })

  it('changes no catalogue name or alias', () => {
    const terms = SEED_PRODUCTS.flatMap((product) => [
      ...productNames(product),
      ...Object.values(product.aliases).flat(),
    ])

    for (const term of terms) {
      expect(normalizeText(trimPhrase(term)), term).toBe(normalizeText(term))
    }
  })
})

describe('phone numbers', () => {
  it.each([
    ['98765 43210', '9876543210'],
    ['+91 98765-43210', '9876543210'],
    ['(98765) 43210', '9876543210'],
    ['९८७६५४३२१०', '9876543210'],
    ['৯৮৭৬৫৪৩২১০', '9876543210'],
    ['௯௮௭௬௫௪௩௨௧௦', '9876543210'],
  ])('reads %s', (raw, phone) => {
    expect(normalizePhone(raw)).toBe(phone)
  })

  it.each(['12345', '987654321012', 'nau aath saat', '', '98765x43210'])(
    'rejects %j',
    (raw) => {
      expect(normalizePhone(raw)).toBeNull()
    },
  )
})
