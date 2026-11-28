import { describe, expect, it } from 'vitest'
import { createRepository } from '../../src/catalogue/repository'
import type { ItemRef, LookupResult } from '../../src/catalogue/types'
import { GOLD_2L, SAFOLA_2L, TOTAL_2L, ref, setup, variantIds } from './helpers'

type Repository = ReturnType<typeof createRepository>

function choose(repository: Repository, chosen: ItemRef, offered = [GOLD_2L, TOTAL_2L]) {
  return repository.recordSelection({ query: SAFOLA_2L, lang: 'hi', chosen, offered })
}

describe('confirmation contract', () => {
  it('only suggests a remembered choice and keeps the other match', async () => {
    const { repository } = await setup()
    await choose(repository, TOTAL_2L)

    const result = await repository.findByAlias(SAFOLA_2L)

    expect(result).toMatchObject({
      status: 'needs_confirmation',
      suggested: TOTAL_2L,
      alternatives: [GOLD_2L],
    })
    expect(result).not.toHaveProperty('match')
  })

  it('suggests the latest choice over a more frequent older one', async () => {
    const { repository } = await setup()
    for (let i = 0; i < 10; i += 1) await choose(repository, GOLD_2L)
    await choose(repository, TOTAL_2L)

    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({ suggested: TOTAL_2L })

    await choose(repository, GOLD_2L)
    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({
      suggested: GOLD_2L,
      alternatives: [TOTAL_2L],
    })
  })

  it('lists every non-suggested candidate once', async () => {
    const { repository } = await setup()
    await repository.addAlias('fortune-sunflower', 'en', 'safola')
    const query = { phrase: 'safola', size: { value: 1, unit: 'l' as const } }
    const total = ref('safola-total', '1l')
    await repository.recordSelection({ query, lang: 'hi', chosen: total, offered: [total] })

    const result = await repository.findByAlias(query)

    expect(result.status).toBe('needs_confirmation')
    expect(variantIds(result)).toEqual([
      'safola-total--1l',
      'fortune-sunflower--1l',
      'safola-gold--1l',
    ])
  })

  it('returns current merged details for each candidate', async () => {
    const { repository } = await setup()
    await repository.setPrice(GOLD_2L.productId, GOLD_2L.variantId, 38500)
    await repository.correctName('safola-gold', 'hi', 'सफोला गोल्ड तेल')

    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({
      candidates: [
        {
          ...GOLD_2L,
          name: 'Safola Gold',
          localNames: { hi: 'सफोला गोल्ड तेल' },
          packSize: 2,
          unit: 'l',
          pricePaise: 38500,
        },
        TOTAL_2L,
      ],
    })
  })

  it('ignores preferences for another phrase or size', async () => {
    const { repository } = await setup()
    await repository.recordSelection({
      query: { phrase: 'safola gold' },
      lang: 'hi',
      chosen: GOLD_2L,
      offered: [GOLD_2L],
    })
    const total1l = ref('safola-total', '1l')
    await repository.recordSelection({
      query: { phrase: 'safola', size: { value: 1, unit: 'l' } },
      lang: 'hi',
      chosen: total1l,
      offered: [total1l],
    })

    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({
      status: 'needs_choice',
      reason: 'no_preference',
    })
  })

  it('asks for a choice when the latest times are tied', async () => {
    const { db } = await setup()
    const repository = createRepository(db, { now: () => 5 })
    await choose(repository, GOLD_2L)
    await choose(repository, TOTAL_2L)

    const result = await repository.findByAlias(SAFOLA_2L)

    expect(result).toMatchObject({ status: 'needs_choice', reason: 'tied_preference' })
    expect(variantIds(result)).toHaveLength(2)
  })

  it('writes nothing on lookup, so a rejected suggestion changes nothing', async () => {
    const { db, repository } = await setup()
    await choose(repository, TOTAL_2L)
    const before = [await db.preferences.toArray(), await db.ownerOverrides.toArray()]

    const first = await repository.findByAlias(SAFOLA_2L)
    const second = await repository.findByAlias(SAFOLA_2L)

    expect(second).toEqual(first)
    expect([await db.preferences.toArray(), await db.ownerOverrides.toArray()]).toEqual(before)
  })

  it('exposes no match on ambiguous results (checked by the compiler)', () => {
    function read(
      result: Extract<LookupResult, { status: 'needs_confirmation' | 'needs_choice' }>,
    ) {
      // @ts-expect-error ambiguous results have no resolved item
      return result.match as unknown
    }
    expect(read).toBeTypeOf('function')
  })
})

describe('saving selections', () => {
  it('saves only the chosen preference and still requires confirmation', async () => {
    const { db, repository } = await setup()
    await choose(repository, GOLD_2L)

    expect(await db.preferences.toArray()).toMatchObject([{ ...GOLD_2L, count: 1 }])
    // Both already match "safola", so no alias is needed.
    expect(await db.ownerOverrides.count()).toBe(0)
    expect(await repository.findByAlias(SAFOLA_2L)).toMatchObject({
      status: 'needs_confirmation',
      suggested: GOLD_2L,
    })
  })

  it('learns a new phrase for every offered product', async () => {
    const { repository } = await setup()
    const query = { phrase: 'dil wala tel', size: { value: 2, unit: 'l' as const } }
    expect((await repository.findByAlias(query)).status).toBe('none')

    await repository.recordSelection({
      query,
      lang: 'hi',
      chosen: GOLD_2L,
      offered: [GOLD_2L, TOTAL_2L],
    })

    expect(await repository.findByAlias(query)).toMatchObject({
      status: 'needs_confirmation',
      suggested: GOLD_2L,
      alternatives: [TOTAL_2L],
    })
  })

  it('does not lose counts when selections run together', async () => {
    const { db, repository } = await setup()
    await Promise.all(Array.from({ length: 10 }, () => choose(repository, GOLD_2L)))

    expect(await db.preferences.toArray()).toMatchObject([{ count: 10 }])
  })

  it('saves nothing for a choice that was not offered or an unknown ID', async () => {
    const { db, repository } = await setup()
    await expect(choose(repository, GOLD_2L, [TOTAL_2L])).rejects.toMatchObject({
      code: 'choice_not_offered',
    })
    await expect(
      choose(repository, GOLD_2L, [GOLD_2L, ref('safola-total', '9l')]),
    ).rejects.toMatchObject({ code: 'unknown_variant' })
    await expect(
      choose(repository, GOLD_2L, [GOLD_2L, ref('gone', '2l')]),
    ).rejects.toMatchObject({ code: 'unknown_product' })

    expect(await db.preferences.count()).toBe(0)
    expect(await db.ownerOverrides.count()).toBe(0)
  })

  it('rolls back the preference when saving an alias fails', async () => {
    const { db, repository } = await setup()
    db.ownerOverrides.hook('creating', () => {
      throw new Error('write failed')
    })

    await expect(
      repository.recordSelection({
        query: { phrase: 'dil wala tel' },
        lang: 'hi',
        chosen: GOLD_2L,
        offered: [GOLD_2L, TOTAL_2L],
      }),
    ).rejects.toThrow()

    expect(await db.preferences.count()).toBe(0)
    expect(await db.ownerOverrides.count()).toBe(0)
  })
})
