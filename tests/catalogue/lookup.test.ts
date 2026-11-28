import { describe, expect, it } from 'vitest'
import { findCandidates, associationKey } from '../../src/catalogue/lookup'
import { mergeCatalogue } from '../../src/catalogue/merge'
import { SEED_PRODUCTS } from '../../src/catalogue/seed/products'
import type { LookupQuery, OwnerOverride, Preference, SeedProduct } from '../../src/catalogue/types'
import { SAFOLA_2L, variantIds } from './helpers'

const catalogue = mergeCatalogue(SEED_PRODUCTS, [], [], [])
const find = (query: LookupQuery, preferences: Preference[] = []) =>
  findCandidates(catalogue, preferences, [], query)

describe('alias lookup', () => {
  it('finds native-script and Latin aliases', () => {
    for (const phrase of ['चीनी', 'chini', 'sakkare', 'சர்க்கரை', 'ਖੰਡ']) {
      expect(variantIds(find({ phrase })), phrase).toEqual(['sugar--1kg'])
    }
  })

  it('does not match partial or unknown text', () => {
    for (const phrase of ['chi', 'vim bar', '', ' - ']) {
      expect(find({ phrase }).status, phrase).toBe('none')
    }
  })

  it('identifies both the product and the variant', () => {
    expect(find({ phrase: 'Parle-G' })).toMatchObject({
      status: 'unique',
      match: { productId: 'parle-g', variantId: 'parle-g--1packet', sizeMatched: null },
    })
  })

  it('asks for a choice between both 2 L Safolas without history', () => {
    const result = find(SAFOLA_2L)
    expect(result).toMatchObject({ status: 'needs_choice', reason: 'no_preference' })
    expect(variantIds(result)).toEqual(['safola-gold--2l', 'safola-total--2l'])
  })

  it('returns every Safola variant when no size is said', () => {
    const result = find({ phrase: 'safola' })
    expect(result.status).toBe('needs_choice')
    expect(variantIds(result)).toHaveLength(5)
  })

  it('is unique for a full name and an equivalent size', () => {
    expect(find({ phrase: 'safola gold', size: { value: 2000, unit: 'ml' } })).toMatchObject({
      status: 'unique',
      match: { variantId: 'safola-gold--2l', sizeMatched: true },
    })
  })

  it('never treats an unavailable size as unique', () => {
    const query: LookupQuery = { phrase: 'parle g', size: { value: 5, unit: 'kg' } }
    const preference: Preference = {
      key: associationKey('parle g', 'parle-g', 'parle-g--1packet'),
      phrase: 'parle g',
      productId: 'parle-g',
      variantId: 'parle-g--1packet',
      count: 1,
      lastSelectedAt: 5,
    }
    const result = find(query, [preference])
    expect(result).toMatchObject({
      status: 'needs_choice',
      reason: 'size_unavailable',
      candidates: [{ variantId: 'parle-g--1packet', sizeMatched: false }],
    })
  })

  it('leaves out retired items unless the owner changed them', () => {
    const retired: SeedProduct[] = SEED_PRODUCTS.map((product) =>
      product.id === 'sugar' ? { ...product, retired: true } : product,
    )
    const lookUp = (overrides: OwnerOverride[]) =>
      findCandidates(mergeCatalogue(retired, [], overrides, []), [], [], { phrase: 'chini' }).status

    expect(lookUp([])).toBe('none')
    expect(
      lookUp([
        {
          key: 'a',
          productId: 'sugar',
          updatedAt: 1,
          kind: 'price',
          variantId: 'sugar--1kg',
          pricePaise: 5000,
        },
      ]),
    ).toBe('unique')
  })

  it('leaves out a retired variant unless the owner priced it', () => {
    const retired: SeedProduct[] = SEED_PRODUCTS.map((product) =>
      product.id === 'safola-gold'
        ? {
            ...product,
            variants: product.variants.map((v) =>
              v.id === 'safola-gold--5l' ? { ...v, retired: true } : v,
            ),
          }
        : product,
    )
    const lookUp = (overrides: OwnerOverride[]) =>
      variantIds(
        findCandidates(mergeCatalogue(retired, [], overrides, []), [], [], { phrase: 'safola gold' }),
      )

    expect(lookUp([])).toEqual(['safola-gold--1l', 'safola-gold--2l'])
    expect(
      lookUp([
        {
          key: 'a',
          productId: 'safola-gold',
          updatedAt: 1,
          kind: 'price',
          variantId: 'safola-gold--5l',
          pricePaise: 95000,
        },
      ]),
    ).toContain('safola-gold--5l')
  })

  it('keeps a retired product when the owner added a variant to it', () => {
    const retired: SeedProduct[] = SEED_PRODUCTS.map((product) =>
      product.id === 'sugar' ? { ...product, retired: true } : product,
    )
    const added: OwnerOverride = {
      key: 'a',
      productId: 'sugar',
      updatedAt: 1,
      kind: 'variantAdd',
      variant: { id: 'user-500g', packSize: 500, unit: 'g', saleType: 'pack', pricePaise: 2500 },
    }

    const result = findCandidates(mergeCatalogue(retired, [], [added], []), [], [], { phrase: 'chini' })

    expect(variantIds(result)).toContain('user-500g')
  })

  it('keeps a retired product that the owner selected', () => {
    const retired: SeedProduct[] = SEED_PRODUCTS.map((product) =>
      product.id === 'sugar' ? { ...product, retired: true } : product,
    )
    const preference: Preference = {
      key: associationKey('chini', 'sugar', 'sugar--1kg'),
      phrase: 'chini',
      productId: 'sugar',
      variantId: 'sugar--1kg',
      count: 3,
      lastSelectedAt: 5,
    }

    const result = findCandidates(mergeCatalogue(retired, [], [], [preference]), [preference], [], {
      phrase: 'chini',
    })

    expect(result.status).toBe('unique')
  })
})
