import { describe, expect, it } from 'vitest'
import { CatalogueDB } from '../../src/catalogue/db'
import { SEED_PRODUCTS, SEED_VERSION } from '../../src/catalogue/seed/products'
import { syncSeedCatalogue } from '../../src/catalogue/seeding'
import type { SeedProduct } from '../../src/catalogue/types'
import { GOLD_2L, SAFOLA_2L, TOTAL_2L, freshName, setup } from './helpers'

const NEXT = SEED_VERSION + 1

/** A later release that renames an alias and changes the price of sugar. */
const corrected: SeedProduct[] = SEED_PRODUCTS.map((product) =>
  product.id === 'sugar'
    ? {
        ...product,
        aliases: { ...product.aliases, ta: ['சர்க்கரை', 'sakkara'] },
        variants: product.variants.map((v) => ({ ...v, pricePaise: 4700 })),
      }
    : product,
)

describe('seed sync', () => {
  it('stores 40 products once, even when run together or again', async () => {
    const db = new CatalogueDB(freshName())
    const results = await Promise.all([syncSeedCatalogue(db), syncSeedCatalogue(db)])
    await syncSeedCatalogue(db)

    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await db.seedProducts.count()).toBe(40)
    expect(await db.meta.get('seedVersion')).toMatchObject({ value: SEED_VERSION })
  })

  it('delivers a corrected default alias', async () => {
    const { db, repository } = await setup()
    await syncSeedCatalogue(db, corrected, NEXT)

    expect((await repository.findByAlias({ phrase: 'sakkara' })).status).toBe('unique')
    expect((await repository.findByAlias({ phrase: 'sarkarai' })).status).toBe('none')
  })

  it('leaves all owner data unchanged, and owner values still win', async () => {
    const { db, repository } = await setup()
    await repository.addProduct({ name: 'Vim bar', lang: 'hi', pricePaise: 1000 })
    await repository.setPrice('sugar', 'sugar--1kg', 5200)
    await repository.addAlias('sugar', 'hi', 'meetha')
    await repository.recordSelection({
      query: SAFOLA_2L,
      lang: 'hi',
      chosen: TOTAL_2L,
      offered: [GOLD_2L, TOTAL_2L],
    })
    const snapshot = async () => [
      await db.ownerProducts.toArray(),
      await db.ownerOverrides.toArray(),
      await db.preferences.toArray(),
    ]
    const before = await snapshot()

    await syncSeedCatalogue(db, corrected, NEXT)

    expect(await snapshot()).toEqual(before)
    expect(await repository.findByAlias({ phrase: 'meetha' })).toMatchObject({
      match: { pricePaise: 5200 },
    })
  })

  it('does nothing for an older or equal version', async () => {
    const { db } = await setup()
    await syncSeedCatalogue(db, corrected, NEXT)
    const before = await db.seedProducts.toArray()

    expect(await syncSeedCatalogue(db, SEED_PRODUCTS, SEED_VERSION)).toBe(false)
    expect(await syncSeedCatalogue(db, SEED_PRODUCTS, NEXT)).toBe(false)
    expect(await db.seedProducts.toArray()).toEqual(before)
  })

  it('rolls back both products and version when a sync fails', async () => {
    const db = new CatalogueDB(freshName())
    db.meta.hook('creating', () => {
      throw new Error('write failed')
    })

    await expect(syncSeedCatalogue(db)).rejects.toThrow()

    expect(await db.seedProducts.count()).toBe(0)
    expect(await db.meta.count()).toBe(0)
  })

  it('keeps both when a new default matches an owner product', async () => {
    const { db, repository } = await setup()
    await repository.addProduct({ name: 'Vim bar', lang: 'en', pricePaise: 1000 })
    const sugar = SEED_PRODUCTS.find((product) => product.id === 'sugar')
    if (!sugar) throw new Error('missing fixture')
    const vim: SeedProduct = {
      ...sugar,
      id: 'vim-bar',
      name: 'Vim bar',
      localNames: { ...sugar.localNames, en: 'Vim bar' },
      aliases: { ...sugar.aliases, en: ['Vim bar'] },
      variants: [
        { id: 'vim-bar--1piece', packSize: 1, unit: 'piece', saleType: 'pack', pricePaise: 1200 },
      ],
    }

    await syncSeedCatalogue(db, [...SEED_PRODUCTS, vim], NEXT)

    expect(await repository.findByAlias({ phrase: 'vim bar' })).toMatchObject({
      status: 'needs_choice',
      candidates: [expect.anything(), expect.anything()],
    })
  })
})
