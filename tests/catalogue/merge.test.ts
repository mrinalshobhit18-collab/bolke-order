import { describe, expect, it } from 'vitest'
import { matchesPhrase } from '../../src/catalogue/lookup'
import { mergeCatalogue } from '../../src/catalogue/merge'
import { SEED_PRODUCTS } from '../../src/catalogue/seed/products'
import type { OwnerOverride } from '../../src/catalogue/types'

const base = { productId: 'sugar', updatedAt: 1 }

const overrides: OwnerOverride[] = [
  // The price is listed before the variant it changes, to show order is irrelevant.
  { ...base, key: 'a', kind: 'price', variantId: 'user-500g', pricePaise: 2500 },
  {
    ...base,
    key: 'b',
    kind: 'variantAdd',
    variant: { id: 'user-500g', packSize: 500, unit: 'g', saleType: 'pack', pricePaise: 2300 },
  },
  { ...base, key: 'c', kind: 'price', variantId: 'sugar--1kg', pricePaise: 4800 },
  { ...base, key: 'd', kind: 'name', lang: 'hi', value: 'शक्कर सफ़ेद' },
  { ...base, key: 'e', kind: 'aliasAdd', lang: 'hi', text: 'meetha' },
  { ...base, key: 'f', kind: 'aliasHide', lang: 'hi', text: 'shakkar' },
]

describe('mergeCatalogue', () => {
  it('equals the defaults when there is no owner data', () => {
    expect(mergeCatalogue(SEED_PRODUCTS, [], [], [])).toEqual(SEED_PRODUCTS)
  })

  it('applies owner prices, names, aliases and variants', () => {
    const sugar = mergeCatalogue(SEED_PRODUCTS, [], overrides, []).find((p) => p.id === 'sugar')
    expect(sugar?.variants.map((v) => [v.id, v.pricePaise])).toEqual([
      ['sugar--1kg', 4800],
      ['user-500g', 2500],
    ])
    expect(sugar?.localNames.hi).toBe('शक्कर सफ़ेद')
    expect(sugar && matchesPhrase(sugar, 'meetha')).toBe(true)
  })

  it('keeps a hidden alias hidden', () => {
    const sugar = mergeCatalogue(SEED_PRODUCTS, [], overrides, []).find((p) => p.id === 'sugar')
    expect(sugar && matchesPhrase(sugar, 'shakkar')).toBe(false)
  })

  it('does not change its inputs', () => {
    const seed = structuredClone([...SEED_PRODUCTS])
    const changes = structuredClone(overrides)
    mergeCatalogue(seed, [], changes, [])
    expect(seed).toEqual(SEED_PRODUCTS)
    expect(changes).toEqual(overrides)
  })
})
