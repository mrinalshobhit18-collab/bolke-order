import { describe, expect, it } from 'vitest'
import { CatalogueDB } from '../../src/catalogue/db'
import { createRepository, type CatalogueRepository } from '../../src/catalogue/repository'
import { SEED_PRODUCTS, SEED_VERSION } from '../../src/catalogue/seed/products'
import { syncSeedCatalogue } from '../../src/catalogue/seeding'
import type {
  ItemRef,
  LookupQuery,
  LookupResult,
  MatchProvenance,
  RejectedCandidate,
  RemovalReason,
  SeedProduct,
} from '../../src/catalogue/types'
import { GOLD_2L, SAFOLA_2L, TOTAL_2L, ref, setup, variantIds } from './helpers'

const SUNFLOWER = ref('fortune-sunflower', '1l')
const GOLD_1L = ref('safola-gold', '1l')
const TOTAL_1L = ref('safola-total', '1l')
const GOLD_5L = ref('safola-gold', '5l')
const SUGAR = ref('sugar', '1kg')
const ATTA_5KG = ref('aashirvaad-atta', '5kg')

const SAFOLA_1L: LookupQuery = { phrase: 'safola', size: { value: 1, unit: 'l' } }
/** A phrase that no name or alias matches. */
const UNKNOWN: LookupQuery = { phrase: 'peela dabba', size: { value: 2, unit: 'l' } }

function provenance(
  item: ItemRef,
  query: LookupQuery | null = SAFOLA_2L,
  addedBy: MatchProvenance['addedBy'] = 'owner_confirmed',
): MatchProvenance {
  return { query, spokenText: query?.phrase ?? null, lang: 'hi', addedBy, ...item }
}

function reject(repository: CatalogueRepository, item: ItemRef, query: LookupQuery = SAFOLA_2L) {
  return repository.recordRemoval({ reason: 'wrong_product', match: provenance(item, query) })
}

function select(
  repository: CatalogueRepository,
  chosen: ItemRef,
  query: LookupQuery = SAFOLA_2L,
  offered: ItemRef[] = [chosen],
) {
  return repository.recordSelection({ query, lang: 'hi', chosen, offered })
}

/** 1 L Safola with a third matching product. */
async function addThirdMatch(repository: CatalogueRepository) {
  await repository.addAlias(SUNFLOWER.productId, 'en', 'safola')
}

async function dump(db: CatalogueDB) {
  const result: Record<string, unknown[]> = {}
  for (const table of db.tables) result[table.name] = await table.toArray()
  return result
}

async function activeRejections(db: CatalogueDB) {
  return (await db.rejections.toArray())
    .filter((item) => item.active)
    .map((item) => item.variantId)
    .sort()
}

async function release(db: CatalogueDB, change: (product: SeedProduct) => SeedProduct) {
  await syncSeedCatalogue(db, SEED_PRODUCTS.map(change), SEED_VERSION + 1)
}

function retire(db: CatalogueDB, productId: string) {
  return release(db, (product) =>
    product.id === productId ? { ...product, retired: true } : product,
  )
}

function retireVariant(db: CatalogueDB, variantId: string) {
  return release(db, (product) => ({
    ...product,
    variants: product.variants.map((v) => (v.id === variantId ? { ...v, retired: true } : v)),
  }))
}

describe('lookup with rejections', () => {
  it('suggests the latest eligible preference and lists the rejected item last', async () => {
    const { repository } = await setup()
    await addThirdMatch(repository)
    await select(repository, TOTAL_1L, SAFOLA_1L)
    await reject(repository, GOLD_1L, SAFOLA_1L)

    const result = await repository.findByAlias(SAFOLA_1L)

    expect(result).toMatchObject({
      status: 'needs_confirmation',
      reason: 'preference',
      suggested: { ...TOTAL_1L, rejected: false },
      alternatives: [
        { ...SUNFLOWER, rejected: false },
        { ...GOLD_1L, rejected: true },
      ],
    })
  })

  it('asks for a choice without an eligible preference, even with one eligible item', async () => {
    const { repository } = await setup()
    await reject(repository, GOLD_2L)

    const result = await repository.findByAlias(SAFOLA_2L)

    expect(result).toMatchObject({ status: 'needs_choice', reason: 'no_preference' })
    expect(variantIds(result)).toEqual([TOTAL_2L.variantId, GOLD_2L.variantId])
  })

  it('ignores a newer preference on a rejected item', async () => {
    const { repository } = await setup()
    await select(repository, TOTAL_2L)
    await select(repository, GOLD_2L)
    await reject(repository, GOLD_2L)

    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({
      status: 'needs_confirmation',
      suggested: TOTAL_2L,
      alternatives: [{ ...GOLD_2L, rejected: true }],
    })
  })

  it('compares only eligible items when looking for a tie', async () => {
    const { db } = await setup()
    const repository = createRepository(db, { now: () => 5 })
    await select(repository, GOLD_2L)
    await select(repository, TOTAL_2L)
    await reject(repository, GOLD_2L)

    // Both preferences have the same time, but Gold no longer counts.
    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({
      status: 'needs_confirmation',
      suggested: TOTAL_2L,
    })
  })

  it('still reports a tie between two eligible items', async () => {
    const { db } = await setup()
    const repository = createRepository(db, { now: () => 5 })
    await addThirdMatch(repository)
    await select(repository, TOTAL_1L, SAFOLA_1L)
    await select(repository, SUNFLOWER, SAFOLA_1L)
    await reject(repository, GOLD_1L, SAFOLA_1L)

    expect(await repository.findByAlias(SAFOLA_1L)).toMatchObject({
      status: 'needs_choice',
      reason: 'tied_preference',
    })
  })

  it('never returns a rejected single match as unique', async () => {
    const { repository } = await setup()
    await select(repository, SUGAR, { phrase: 'chini' })
    await reject(repository, SUGAR, { phrase: 'chini' })

    expect(await repository.findByAlias({ phrase: 'chini' })).toMatchObject({
      status: 'needs_choice',
      reason: 'all_rejected',
      candidates: [{ ...SUGAR, rejected: true }],
    })
  })

  it('asks for a choice when every candidate is rejected', async () => {
    const { repository } = await setup()
    await reject(repository, GOLD_2L)
    await reject(repository, TOTAL_2L)

    const result = await repository.findByAlias(SAFOLA_2L)

    expect(result).toMatchObject({ status: 'needs_choice', reason: 'all_rejected' })
    expect(variantIds(result)).toHaveLength(2)
  })

  it('leaves other phrases and variants alone', async () => {
    const { repository } = await setup()
    await reject(repository, GOLD_2L)

    expect(
      await repository.findByAlias({ phrase: 'safola gold', size: { value: 2, unit: 'l' } }),
    ).toMatchObject({ status: 'unique', match: { ...GOLD_2L, rejected: false } })
    const oneLitre = await repository.findByAlias(SAFOLA_1L)
    expect(oneLitre.status === 'needs_choice' && oneLitre.candidates.some((c) => c.rejected)).toBe(
      false,
    )
  })

  it('applies to equivalent text but not to another script', async () => {
    const { repository } = await setup()
    await reject(repository, SUGAR, { phrase: 'chini' })

    expect(await repository.findByAlias({ phrase: ' CHINI! ' })).toMatchObject({
      reason: 'all_rejected',
    })
    expect((await repository.findByAlias({ phrase: 'चीनी' })).status).toBe('unique')
  })

  it('does not substitute another size for a rejected or unavailable one', async () => {
    const { repository } = await setup()
    await reject(repository, GOLD_2L)
    await reject(repository, TOTAL_2L)

    expect(variantIds(await repository.findByAlias(SAFOLA_2L)).sort()).toEqual([
      GOLD_2L.variantId,
      TOTAL_2L.variantId,
    ])
    expect(
      await repository.findByAlias({ phrase: 'safola', size: { value: 3, unit: 'l' } }),
    ).toMatchObject({ reason: 'size_unavailable' })
  })

  it('does not make a new default unique beside a rejected item', async () => {
    const { db, repository } = await setup()
    await reject(repository, SUGAR, { phrase: 'chini' })
    const sugar = SEED_PRODUCTS.find((product) => product.id === 'sugar')
    if (!sugar) throw new Error('missing fixture')
    await syncSeedCatalogue(
      db,
      [
        ...SEED_PRODUCTS,
        {
          ...sugar,
          id: 'brown-sugar',
          variants: [{ ...sugar.variants[0]!, id: 'brown-sugar--1kg' }],
        },
      ],
      SEED_VERSION + 1,
    )

    expect(await repository.findByAlias({ phrase: 'chini' })).toMatchObject({
      status: 'needs_choice',
      reason: 'no_preference',
    })
  })

  it('cannot use a rejected candidate as a match or suggestion (checked by the compiler)', () => {
    function misuse(rejected: RejectedCandidate): LookupResult[] {
      return [
        // @ts-expect-error a rejected candidate is not a match
        { query: SAFOLA_2L, status: 'unique', match: rejected },
        {
          query: SAFOLA_2L,
          status: 'needs_confirmation',
          reason: 'unverified_match',
          // @ts-expect-error a rejected candidate is not a suggestion
          suggested: rejected,
          alternatives: [],
        },
      ]
    }
    expect(misuse).toBeTypeOf('function')
  })

  it('writes nothing to any store', async () => {
    const { db, repository } = await setup()
    await select(repository, TOTAL_2L)
    await reject(repository, GOLD_2L)
    const before = await dump(db)

    await repository.findByAlias(SAFOLA_2L)
    await repository.findByAlias(UNKNOWN, [GOLD_2L])
    await repository.findByAlias({ phrase: 'chini' })

    expect(await dump(db)).toEqual(before)
  })
})

describe('parser proposals', () => {
  it('asks to confirm a sole parser-only match', async () => {
    const { repository } = await setup()

    expect(await repository.findByAlias(UNKNOWN, [GOLD_2L])).toMatchObject({
      status: 'needs_confirmation',
      reason: 'unverified_match',
      suggested: { ...GOLD_2L, aliasMatched: false },
      alternatives: [],
    })
  })

  it('never makes a parser-only item unique after size filtering', async () => {
    const { repository } = await setup()

    // "sugar" matches only a 1 kg item; the parser proposes a 5 kg one.
    const result = await repository.findByAlias(
      { phrase: 'sugar', size: { value: 5, unit: 'kg' } },
      [ATTA_5KG],
    )

    expect(result).toMatchObject({
      status: 'needs_confirmation',
      reason: 'unverified_match',
      suggested: ATTA_5KG,
    })
  })

  it('stays unique when the parser agrees with the only alias match', async () => {
    const { repository } = await setup()

    expect(await repository.findByAlias({ phrase: 'chini' }, [SUGAR, SUGAR])).toMatchObject({
      status: 'unique',
      match: { ...SUGAR, aliasMatched: true },
    })
  })

  it('adds proposals to alias matches without hiding or repeating any', async () => {
    const { repository } = await setup()

    const result = await repository.findByAlias(SAFOLA_1L, [GOLD_1L, SUNFLOWER, SUNFLOWER])

    expect(result.status).toBe('needs_choice')
    expect(variantIds(result).sort()).toEqual([
      SUNFLOWER.variantId,
      GOLD_1L.variantId,
      TOTAL_1L.variantId,
    ])
  })

  it('considers every variant when the proposal names only a product', async () => {
    const { repository } = await setup()

    const result = await repository.findByAlias({ phrase: 'peela dabba' }, [
      { productId: 'safola-gold' },
    ])

    expect(result.status).toBe('needs_choice')
    expect(variantIds(result)).toHaveLength(3)
  })

  it('ignores unknown IDs and never widens a bad variant ID', async () => {
    const { repository } = await setup()

    const result = await repository.findByAlias(UNKNOWN, [
      { productId: 'invented' },
      { productId: 'safola-gold', variantId: 'safola-gold--9l' },
    ])

    expect(result.status).toBe('none')
  })

  it('does not auto-add any of several parser-only matches', async () => {
    const { repository } = await setup()

    expect(await repository.findByAlias(UNKNOWN, [GOLD_2L, TOTAL_2L])).toMatchObject({
      status: 'needs_choice',
      reason: 'no_preference',
    })
  })

  it('applies rejections to parser proposals', async () => {
    const { repository } = await setup()
    await reject(repository, GOLD_2L, UNKNOWN)

    expect(await repository.findByAlias(UNKNOWN, [GOLD_2L])).toMatchObject({
      status: 'needs_choice',
      reason: 'all_rejected',
    })
  })

  it('teaches the alias on confirmation, for the product rather than the size', async () => {
    const { repository } = await setup()
    await select(repository, GOLD_2L, UNKNOWN)

    expect(await repository.findByAlias(UNKNOWN)).toMatchObject({
      status: 'unique',
      match: GOLD_2L,
    })
    expect(await repository.findByAlias({ phrase: UNKNOWN.phrase })).toMatchObject({
      status: 'needs_confirmation',
      reason: 'preference',
      suggested: GOLD_2L,
    })
    expect(
      await repository.findByAlias({ phrase: UNKNOWN.phrase, size: { value: 5, unit: 'l' } }),
    ).toMatchObject({ status: 'unique', match: GOLD_5L })
  })

  it('learns nothing from a declined suggestion', async () => {
    const { db, repository } = await setup()
    const before = await dump(db)

    const first = await repository.findByAlias(UNKNOWN, [GOLD_2L])

    expect(await repository.findByAlias(UNKNOWN, [GOLD_2L])).toEqual(first)
    expect((await repository.findByAlias(UNKNOWN)).status).toBe('none')
    expect(await dump(db)).toEqual(before)
  })
})

describe('recording a removal', () => {
  const otherReasons: RemovalReason[] = ['changed_mind', 'duplicate', 'out_of_stock', 'unclear']

  it.each(otherReasons)('writes nothing for %s', async (reason) => {
    const { db, repository } = await setup()
    const before = await dump(db)

    const result = await repository.recordRemoval({ reason, match: provenance(GOLD_2L) })

    expect(result).toEqual({ rejectionRecorded: false })
    expect(await dump(db)).toEqual(before)
  })

  it('saves a rejection and changes no other store', async () => {
    const { db, repository } = await setup()
    await select(repository, GOLD_2L)
    await repository.addAlias('sugar', 'hi', 'meetha')
    const { rejections: _before, ...others } = await dump(db)

    const result = await reject(repository, GOLD_2L, {
      phrase: ' Safola ',
      size: { value: 2, unit: 'l' },
    })

    expect(result).toEqual({ rejectionRecorded: true })
    const { rejections, ...after } = await dump(db)
    expect(after).toEqual(others)
    expect(rejections).toMatchObject([
      { phrase: 'safola', ...GOLD_2L, active: true, rejectedAt: expect.any(Number) },
    ])
  })

  it.each(['auto_unique', 'owner_confirmed', 'owner_chosen'] as const)(
    'accepts a wrong-product report for an %s line',
    async (addedBy) => {
      const { db, repository } = await setup()

      await repository.recordRemoval({
        reason: 'wrong_product',
        match: provenance(GOLD_2L, SAFOLA_2L, addedBy),
      })

      expect(await activeRejections(db)).toEqual([GOLD_2L.variantId])
    },
  )

  it('records nothing for a line without a phrase', async () => {
    const { db, repository } = await setup()

    const result = await repository.recordRemoval({
      reason: 'wrong_product',
      match: provenance(GOLD_2L, null),
    })

    expect(result).toEqual({ rejectionRecorded: false })
    expect(await db.rejections.count()).toBe(0)
  })

  it('keeps one unchanged record when submitted twice', async () => {
    const { db, repository } = await setup()
    await reject(repository, GOLD_2L)
    const first = await db.rejections.toArray()

    await Promise.all([reject(repository, GOLD_2L), reject(repository, GOLD_2L)])

    expect(await db.rejections.toArray()).toEqual(first)
  })

  it('rejects invalid input without writing', async () => {
    const { db, repository } = await setup()

    await expect(reject(repository, GOLD_2L, { phrase: ' - ' })).rejects.toMatchObject({
      code: 'blank_text',
    })
    await expect(reject(repository, ref('invented', '2l'))).rejects.toMatchObject({
      code: 'unknown_product',
    })
    await expect(reject(repository, ref('safola-gold', '9l'))).rejects.toMatchObject({
      code: 'unknown_variant',
    })
    expect(await db.rejections.count()).toBe(0)
  })

  it('saves nothing when the write fails', async () => {
    const { db, repository } = await setup()
    db.rejections.hook('creating', () => {
      throw new Error('write failed')
    })

    await expect(reject(repository, GOLD_2L)).rejects.toThrow()

    expect(await db.rejections.count()).toBe(0)
  })

  it('accepts owner-added variants', async () => {
    const { db, repository } = await setup()
    const added = await repository.addVariant('sugar', {
      packSize: 500,
      unit: 'g',
      pricePaise: 2500,
    })

    await reject(repository, { productId: 'sugar', variantId: added.id }, { phrase: 'chini' })

    expect(await activeRejections(db)).toEqual([added.id])
  })
})

describe('reversal by selection', () => {
  it('reverses only the exact rejection, and the item can rank again', async () => {
    const { db, repository } = await setup()
    await reject(repository, GOLD_2L)
    await reject(repository, TOTAL_2L)
    await reject(repository, GOLD_1L, SAFOLA_1L)
    await reject(repository, GOLD_2L, { phrase: 'safola gold' })

    await select(repository, GOLD_2L, SAFOLA_2L, [GOLD_2L, TOTAL_2L])

    expect(await activeRejections(db)).toEqual(
      [GOLD_1L.variantId, GOLD_2L.variantId, TOTAL_2L.variantId].sort(),
    )
    expect(await db.rejections.count()).toBe(4)
    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({
      status: 'needs_confirmation',
      suggested: GOLD_2L,
      alternatives: [{ ...TOTAL_2L, rejected: true }],
    })
  })

  it('is not triggered by a learned alias or an unrelated owner change', async () => {
    const { db, repository } = await setup()
    await reject(repository, TOTAL_2L, UNKNOWN)

    await select(repository, GOLD_2L, UNKNOWN, [GOLD_2L, TOTAL_2L])
    await repository.setPrice(TOTAL_2L.productId, TOTAL_2L.variantId, 39900)
    await repository.hideAlias(TOTAL_2L.productId, 'hi', UNKNOWN.phrase)

    expect(await activeRejections(db)).toEqual([TOTAL_2L.variantId])
  })

  it('can be rejected again afterwards, with a new time', async () => {
    const { db, repository } = await setup()
    await reject(repository, GOLD_2L)
    const first = (await db.rejections.toArray())[0]!
    await select(repository, GOLD_2L)

    await reject(repository, GOLD_2L)

    const again = await db.rejections.toArray()
    expect(again).toHaveLength(1)
    expect(again[0]!.active).toBe(true)
    expect(again[0]!.rejectedAt).toBeGreaterThan(first.rejectedAt)
  })

  it('leaves preference, alias and rejection unchanged if the reversal fails', async () => {
    const { db, repository } = await setup()
    await reject(repository, GOLD_2L, UNKNOWN)
    const before = await dump(db)
    db.rejections.hook('updating', () => {
      throw new Error('write failed')
    })

    await expect(select(repository, GOLD_2L, UNKNOWN)).rejects.toThrow()

    expect(await dump(db)).toEqual(before)
  })
})

describe('reversal by adding an alias', () => {
  it('clears the rejection for a single-variant product without a variant ID', async () => {
    const { db, repository } = await setup()
    await reject(repository, SUGAR, { phrase: 'chini' })

    const result = await repository.addAlias('sugar', 'hi', 'Chini')

    expect(result).toEqual({ clearedVariantId: SUGAR.variantId, stillRejectedVariantIds: [] })
    expect(await activeRejections(db)).toEqual([])
    expect((await repository.findByAlias({ phrase: 'chini' })).status).toBe('unique')
  })

  it('saves the alias but clears nothing when the size is unknown', async () => {
    const { db, repository } = await setup()
    await reject(repository, GOLD_2L, { phrase: 'peela dabba' })
    await reject(repository, GOLD_1L, { phrase: 'peela dabba' })

    const result = await repository.addAlias('safola-gold', 'hi', 'peela dabba')

    expect(result).toEqual({
      clearedVariantId: null,
      stillRejectedVariantIds: [GOLD_1L.variantId, GOLD_2L.variantId],
    })
    expect(await activeRejections(db)).toEqual([GOLD_1L.variantId, GOLD_2L.variantId])
    expect(variantIds(await repository.findByAlias({ phrase: 'peela dabba' }))).toHaveLength(3)
  })

  it('clears only the variant that was given', async () => {
    const { db, repository } = await setup()
    await reject(repository, GOLD_2L)
    await reject(repository, GOLD_1L, SAFOLA_1L)
    await reject(repository, TOTAL_2L)
    await reject(repository, GOLD_2L, { phrase: 'safola gold' })

    const result = await repository.addAlias('safola-gold', 'en', 'safola', GOLD_2L.variantId)

    expect(result).toEqual({
      clearedVariantId: GOLD_2L.variantId,
      stillRejectedVariantIds: [GOLD_1L.variantId],
    })
    expect(await activeRejections(db)).toEqual(
      [GOLD_1L.variantId, GOLD_2L.variantId, TOTAL_2L.variantId].sort(),
    )
  })

  it('reports nothing to ask about when nothing was rejected', async () => {
    const { repository } = await setup()

    expect(await repository.addAlias('safola-gold', 'hi', 'peela dabba')).toEqual({
      clearedVariantId: null,
      stillRejectedVariantIds: [],
    })
    expect(
      await repository.addAlias('safola-gold', 'hi', 'peela dabba', GOLD_2L.variantId),
    ).toEqual({ clearedVariantId: null, stillRejectedVariantIds: [] })
  })

  it('saves nothing for an invalid variant ID', async () => {
    const { db, repository } = await setup()

    await expect(
      repository.addAlias('safola-gold', 'hi', 'peela dabba', TOTAL_2L.variantId),
    ).rejects.toMatchObject({ code: 'unknown_variant' })

    expect(await db.ownerOverrides.count()).toBe(0)
  })

  it('counts only available variants', async () => {
    const { db, repository } = await setup()
    await reject(repository, TOTAL_2L)
    await retireVariant(db, TOTAL_1L.variantId)

    const result = await repository.addAlias('safola-total', 'en', 'safola')

    expect(result.clearedVariantId).toBe(TOTAL_2L.variantId)
  })

  it('saves no alias if the reversal fails', async () => {
    const { db, repository } = await setup()
    await reject(repository, SUGAR, { phrase: 'chini' })
    const before = await dump(db)
    db.rejections.hook('updating', () => {
      throw new Error('write failed')
    })

    await expect(repository.addAlias('sugar', 'hi', 'chini')).rejects.toThrow()

    expect(await dump(db)).toEqual(before)
  })
})

describe('rejections and retired items', () => {
  it('can reject an already retired item without bringing it back', async () => {
    const { db, repository } = await setup()
    await retire(db, 'safola-total')

    await reject(repository, TOTAL_2L)

    expect(await activeRejections(db)).toEqual([TOTAL_2L.variantId])
    expect(await repository.getProduct('safola-total')).toBeUndefined()
  })

  it('does not preserve an item through a rejection and a learned alias', async () => {
    const { db, repository } = await setup()
    await select(repository, GOLD_2L, UNKNOWN, [GOLD_2L, TOTAL_2L])
    await reject(repository, TOTAL_2L, UNKNOWN)
    await reject(repository, GOLD_5L)

    await retire(db, 'safola-total')

    expect(await repository.getProduct('safola-total')).toBeUndefined()
  })

  it('does not preserve a rejected retired variant', async () => {
    const { db, repository } = await setup()
    await reject(repository, GOLD_5L)

    await retireVariant(db, GOLD_5L.variantId)

    expect((await repository.getProduct('safola-gold'))?.variants).toHaveLength(2)
  })

  it('keeps an earlier selection, still rejected for that phrase', async () => {
    const { db, repository } = await setup()
    await select(repository, TOTAL_2L)
    await reject(repository, TOTAL_2L)

    await retire(db, 'safola-total')

    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({
      status: 'needs_choice',
      reason: 'no_preference',
      candidates: [GOLD_2L, { ...TOTAL_2L, rejected: true }],
    })
  })

  it('keeps an owner-changed item that was also rejected', async () => {
    const { db, repository } = await setup()
    await repository.setPrice(TOTAL_2L.productId, TOTAL_2L.variantId, 39900)
    await reject(repository, TOTAL_2L)

    await retire(db, 'safola-total')

    expect(await repository.getProduct('safola-total')).toBeDefined()
  })

  it('creates no preference for a unique match that is merely looked up', async () => {
    const { db, repository } = await setup()

    expect((await repository.findByAlias({ phrase: 'parle g' })).status).toBe('unique')

    expect(await db.preferences.count()).toBe(0)
  })
})

describe('persistence', () => {
  it('keeps active and inactive rejections through updates and reopening', async () => {
    const { db, repository } = await setup()
    await reject(repository, GOLD_2L)
    await reject(repository, TOTAL_2L)
    await select(repository, TOTAL_2L)
    const before = await db.rejections.toArray()

    await retire(db, 'sugar')
    db.close()
    const reopened = new CatalogueDB(db.name)

    expect(before.map((item) => item.active).sort()).toEqual([false, true])
    expect(await reopened.rejections.toArray()).toEqual(before)
  })
})
