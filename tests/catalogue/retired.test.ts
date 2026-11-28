/**
 * A retired product or variant stays available only if the owner explicitly
 * changed it or selected it.
 */
import { describe, expect, it } from 'vitest'
import type { CatalogueDB } from '../../src/catalogue/db'
import type { CatalogueRepository } from '../../src/catalogue/repository'
import { SEED_PRODUCTS, SEED_VERSION } from '../../src/catalogue/seed/products'
import { syncSeedCatalogue } from '../../src/catalogue/seeding'
import type { ItemRef } from '../../src/catalogue/types'
import { GOLD_2L, SAFOLA_2L, TOTAL_2L, ref, setup, variantIds } from './helpers'

const NEW_PHRASE = { phrase: 'dil wala tel', size: { value: 2, unit: 'l' as const } }

/** Ships a later default catalogue that retires a whole product. */
async function retireProduct(db: CatalogueDB, productId: string) {
  await syncSeedCatalogue(
    db,
    SEED_PRODUCTS.map((product) =>
      product.id === productId ? { ...product, retired: true } : product,
    ),
    SEED_VERSION + 1,
  )
}

/** Ships a later default catalogue that retires some variants. */
async function retireVariants(db: CatalogueDB, retiredIds: string[]) {
  await syncSeedCatalogue(
    db,
    SEED_PRODUCTS.map((product) => ({
      ...product,
      variants: product.variants.map((v) =>
        retiredIds.includes(v.id) ? { ...v, retired: true } : v,
      ),
    })),
    SEED_VERSION + 1,
  )
}

function select(
  repository: CatalogueRepository,
  chosen: ItemRef,
  query = NEW_PHRASE,
  offered = [GOLD_2L, TOTAL_2L],
) {
  return repository.recordSelection({ query, lang: 'hi', chosen, offered })
}

describe('retired products', () => {
  it('drops a product that was offered but not selected, despite the learned phrase', async () => {
    const { db, repository } = await setup()
    await select(repository, GOLD_2L)

    await retireProduct(db, 'safola-total')

    expect(await repository.getProduct('safola-total')).toBeUndefined()
    expect(variantIds(await repository.findByAlias(NEW_PHRASE))).toEqual([GOLD_2L.variantId])
  })

  it('keeps a selected product when the selection learned a new phrase', async () => {
    const { db, repository } = await setup()
    await select(repository, TOTAL_2L)

    await retireProduct(db, 'safola-total')

    expect(variantIds(await repository.findByAlias(NEW_PHRASE))).toContain(TOTAL_2L.variantId)
  })

  it('keeps a selected product when no phrase had to be learned', async () => {
    const { db, repository } = await setup()
    await select(repository, TOTAL_2L, SAFOLA_2L)
    expect(await db.ownerOverrides.count()).toBe(0)

    await retireProduct(db, 'safola-total')

    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({
      status: 'needs_confirmation',
      suggested: TOTAL_2L,
    })
  })

  const explicitChanges: [string, (repository: CatalogueRepository) => Promise<unknown>][] = [
    ['a price', (r) => r.setPrice('safola-total', TOTAL_2L.variantId, 39900)],
    ['a name', (r) => r.correctName('safola-total', 'hi', 'सफोला टोटल तेल')],
    ['an added alias', (r) => r.addAlias('safola-total', 'hi', 'hara dabba')],
    ['a hidden alias', (r) => r.hideAlias('safola-total', 'hi', 'सफोला')],
    ['an added variant', (r) => r.addVariant('safola-total', { packSize: 5, unit: 'l', pricePaise: 95000 })],
  ]

  it.each(explicitChanges)('keeps a product the owner changed: %s', async (_label, change) => {
    const { db, repository } = await setup()
    await change(repository)

    await retireProduct(db, 'safola-total')

    expect(await repository.getProduct('safola-total')).toBeDefined()
  })

  it('still finds a changed product by a phrase learned while it was only offered', async () => {
    const { db, repository } = await setup()
    await select(repository, GOLD_2L)
    await repository.setPrice('safola-total', TOTAL_2L.variantId, 39900)

    await retireProduct(db, 'safola-total')

    expect(variantIds(await repository.findByAlias(NEW_PHRASE))).toContain(TOTAL_2L.variantId)
  })

  it('drops it again once the only explicit change is removed', async () => {
    const { db, repository } = await setup()
    await select(repository, GOLD_2L)
    await repository.setPrice('safola-total', TOTAL_2L.variantId, 39900)
    await retireProduct(db, 'safola-total')

    await repository.resetPrice('safola-total', TOTAL_2L.variantId)

    expect(await repository.getProduct('safola-total')).toBeUndefined()
  })

  it('keeps it when the owner later adds a learned phrase explicitly', async () => {
    const { db, repository } = await setup()
    await select(repository, GOLD_2L)
    await repository.addAlias('safola-total', 'hi', NEW_PHRASE.phrase)

    await retireProduct(db, 'safola-total')

    expect(await repository.getProduct('safola-total')).toBeDefined()
  })

  it('never lets learning replace an owner decision on an unselected product', async () => {
    const { db, repository } = await setup()
    await repository.hideAlias('safola-total', 'hi', NEW_PHRASE.phrase)
    const before = await db.ownerOverrides.toArray()

    await select(repository, GOLD_2L)

    expect(await db.ownerOverrides.where('productId').equals('safola-total').toArray()).toEqual(
      before,
    )
    await retireProduct(db, 'safola-total')
    expect(await repository.getProduct('safola-total')).toBeDefined()
  })
})

describe('retired variants', () => {
  const gold1l = ref('safola-gold', '1l')
  const gold5l = ref('safola-gold', '5l')

  it('keeps only the retired variant that was selected', async () => {
    const { db, repository } = await setup()
    await select(repository, gold5l, { phrase: 'safola gold', size: { value: 5, unit: 'l' } }, [
      gold5l,
      gold1l,
    ])

    await retireVariants(db, [gold1l.variantId, gold5l.variantId])

    expect(variantIds(await repository.findByAlias({ phrase: 'safola gold' })).sort()).toEqual([
      'safola-gold--2l',
      'safola-gold--5l',
    ])
  })
})
