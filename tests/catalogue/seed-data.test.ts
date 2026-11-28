import { describe, expect, it } from 'vitest'
import { matchesPhrase } from '../../src/catalogue/lookup'
import { normalizeText } from '../../src/catalogue/normalize'
import { SEED_PRODUCTS } from '../../src/catalogue/seed/products'
import { UNITS } from '../../src/catalogue/types'
import { LANG_CODES, type LangCode } from '../../src/shared/languages'
import { RELEASED_IDS } from './fixtures/released-ids'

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

const byId = (id: string) => SEED_PRODUCTS.find((product) => product.id === id)

describe('seed data', () => {
  it('has 40 products with unique product and variant IDs', () => {
    expect(SEED_PRODUCTS).toHaveLength(40)
    const productIds = SEED_PRODUCTS.map((product) => product.id)
    const variantIds = SEED_PRODUCTS.flatMap((product) => product.variants.map((v) => v.id))
    expect(new Set(productIds).size).toBe(productIds.length)
    expect(new Set(variantIds).size).toBe(variantIds.length)
  })

  it('gives every variant a valid size, unit and price', () => {
    for (const product of SEED_PRODUCTS) {
      expect(product.variants.length, product.id).toBeGreaterThan(0)
      for (const variant of product.variants) {
        expect(variant.packSize, variant.id).toBeGreaterThan(0)
        expect(UNITS, variant.id).toContain(variant.unit)
        expect(Number.isSafeInteger(variant.pricePaise), variant.id).toBe(true)
        expect(variant.pricePaise, variant.id).toBeGreaterThan(0)
      }
    }
  })

  it('has a name and alias in every language, in the native script', () => {
    for (const product of SEED_PRODUCTS) {
      for (const lang of LANG_CODES) {
        const label = `${product.id} ${lang}`
        expect(normalizeText(product.localNames[lang]), label).not.toBe('')
        expect(product.aliases[lang].length, label).toBeGreaterThan(0)
        if (lang !== 'en') {
          expect(
            product.aliases[lang].some((alias) => SCRIPTS[lang].test(alias)),
            label,
          ).toBe(true)
        }
      }
    }
  })

  it('does not repeat an alias within a language', () => {
    for (const product of SEED_PRODUCTS) {
      for (const lang of LANG_CODES) {
        const normalized = product.aliases[lang].map(normalizeText)
        expect(new Set(normalized).size, `${product.id} ${lang}`).toBe(normalized.length)
      }
    }
  })

  it('knows sugar by its regional words', () => {
    const sugar = byId('sugar')
    expect(sugar?.aliases.hi).toContain('chini')
    expect(sugar?.aliases.mr).toContain('sakhar')
    expect(sugar?.aliases.ta).toContain('sarkarai')
    expect(sugar?.aliases.kn).toContain('sakkare')
    expect(sugar?.aliases.pa).toContain('khand')
  })

  it('offers branded atta wherever loose atta matches a general word', () => {
    const loose = byId('atta-loose')
    const branded = byId('aashirvaad-atta')
    expect(loose && branded).toBeTruthy()
    if (!loose || !branded) return
    const ownName = new Set(Object.values(loose.localNames))
    for (const alias of Object.values(loose.aliases).flat()) {
      if (!ownName.has(alias)) {
        expect(matchesPhrase(branded, normalizeText(alias)), alias).toBe(true)
      }
    }
  })

  it('has the Safola variants and leaves out Vim bar', () => {
    expect(byId('safola-gold')?.variants.map((v) => v.id)).toEqual([
      'safola-gold--1l',
      'safola-gold--2l',
      'safola-gold--5l',
    ])
    expect(byId('safola-total')?.variants.map((v) => v.id)).toContain('safola-total--2l')
    expect(SEED_PRODUCTS.some((product) => matchesPhrase(product, 'vim bar'))).toBe(false)
  })

  it('keeps every previously shipped ID', () => {
    for (const [productId, variantIds] of Object.entries(RELEASED_IDS)) {
      const ids = byId(productId)?.variants.map((v) => v.id) ?? []
      for (const variantId of variantIds) expect(ids, productId).toContain(variantId)
    }
  })
})
