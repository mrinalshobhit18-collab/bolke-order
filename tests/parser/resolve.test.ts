import { describe, expect, it, vi } from 'vitest'
import type { CatalogueDB } from '../../src/catalogue/db'
import type { ParsedItem, ParsedOrder } from '../../src/parser/contract'
import { parseOrder } from '../../src/parser/parser'
import { quantityFor, resolveItems } from '../../src/parser/resolve'
import { GOLD_2L, SAFOLA_2L, TOTAL_2L, setup, variantIds } from '../catalogue/helpers'
import { fakeFetch, jsonResponse, wireItem, wireResponse } from './helpers'

function item(overrides: Partial<ParsedItem> = {}): ParsedItem {
  return {
    spokenText: 'chini',
    phrase: 'chini',
    measure: null,
    count: null,
    countUnit: null,
    unrecognizedUnit: false,
    pricePaise: null,
    confidence: 0.9,
    proposal: null,
    ...overrides,
  }
}

function order(items: ParsedItem[], overrides: Partial<ParsedOrder> = {}): ParsedOrder {
  return {
    intent: 'add_items',
    lang: 'hi',
    transcript: 'test',
    items,
    customer: { name: null, phone: null },
    answer: null,
    removalReasonHint: null,
    ...overrides,
  }
}

const safola = () => item({ phrase: 'safola', measure: { value: 2, unit: 'l' } })

async function dump(db: CatalogueDB) {
  const result: Record<string, unknown[]> = {}
  for (const table of db.tables) result[table.name] = await table.toArray()
  return result
}

async function resolveOne(
  repository: Awaited<ReturnType<typeof setup>>['repository'],
  parsed: ParsedItem,
) {
  const result = await resolveItems(order([parsed]), repository)
  if (!result.ok || !result.items[0]) throw new Error('expected one resolved item')
  return result.items[0]
}

describe('resolveItems', () => {
  it('sends the exact phrase, size and proposal through findByAlias', async () => {
    const { repository } = await setup()
    const spy = vi.spyOn(repository, 'findByAlias')

    await resolveOne(repository, { ...safola(), proposal: { productId: 'safola-gold' } })

    expect(spy.mock.calls).toEqual([
      [{ phrase: 'safola' }, [{ productId: 'safola-gold' }]],
      [{ phrase: 'safola', size: { value: 2, unit: 'l' } }, [{ productId: 'safola-gold' }]],
    ])
  })

  it('keeps on the result the query that was actually used', async () => {
    const { repository } = await setup()

    const sugar = await resolveOne(repository, item({ measure: { value: 2, unit: 'kg' } }))
    const oil = await resolveOne(repository, safola())

    expect(sugar.lookup.query).toEqual({ phrase: 'chini' })
    expect(oil.lookup.query).toEqual(SAFOLA_2L)
  })

  it('reports an unavailable size when the dimension does not fit', async () => {
    const { repository } = await setup()

    const result = await resolveOne(repository, item({ measure: { value: 2, unit: 'l' } }))

    expect(result.lookup).toMatchObject({ status: 'needs_choice', reason: 'size_unavailable' })
  })

  it('still honours a rejection when the parser proposes the rejected item', async () => {
    const { repository } = await setup()
    await repository.recordRemoval({
      reason: 'wrong_product',
      match: {
        ...GOLD_2L,
        query: SAFOLA_2L,
        spokenText: 'safola',
        lang: 'hi',
        addedBy: 'owner_chosen',
      },
    })

    const { lookup } = await resolveOne(repository, {
      ...safola(),
      proposal: { productId: 'safola-gold' },
    })

    expect(lookup.status).toBe('needs_choice')
    expect(variantIds(lookup)).toEqual([TOTAL_2L.variantId, GOLD_2L.variantId])
    expect(lookup).toMatchObject({ candidates: [{ rejected: false }, { rejected: true }] })
  })

  it('suggests a preference but still asks for confirmation', async () => {
    const { repository } = await setup()
    await repository.recordSelection({
      query: SAFOLA_2L,
      lang: 'hi',
      chosen: GOLD_2L,
      offered: [GOLD_2L, TOTAL_2L],
    })

    const result = await resolveOne(repository, safola())

    expect(result.lookup).toMatchObject({ status: 'needs_confirmation', reason: 'preference' })
    expect(result.confirmReasons).toEqual(['not_unique'])
  })

  it('writes nothing, even for a removal with a spoken reason', async () => {
    const { db, repository } = await setup()
    const before = await dump(db)

    await resolveItems(order([safola()]), repository)
    await resolveItems(
      order([item({ phrase: 'safola' })], {
        intent: 'remove_item',
        removalReasonHint: 'wrong_product',
      }),
      repository,
    )

    expect(await dump(db)).toEqual(before)
  })

  it.each(['answer', 'new_product', 'show_total', 'send_whatsapp', 'print', 'unknown'] as const)(
    'does not look anything up for %s',
    async (intent) => {
      const { repository } = await setup()
      const spy = vi.spyOn(repository, 'findByAlias')

      const result = await resolveItems(order([item()], { intent }), repository)

      expect(result).toEqual({ ok: true, items: [] })
      expect(spy).not.toHaveBeenCalled()
    },
  )

  it('returns a typed error instead of rejecting', async () => {
    const result = await resolveItems(order([item()]), {
      findByAlias: () => Promise.reject(new Error('database closed')),
    })

    expect(result).toEqual({ ok: false, error: { code: 'catalogue_error' } })
  })

  it('asks about an unsure reply even when the match is unique', async () => {
    const text = 'ek kilo chini shayad'
    const reply = wireResponse({
      items: [wireItem({ spoken_text: 'ek kilo chini', confidence: 0.5 })],
    })
    const parsed = await parseOrder(
      { text, lang: 'hi' },
      { fetch: fakeFetch(jsonResponse(reply)).fetch },
    )
    if (!parsed.ok) throw new Error(parsed.error.code)
    const { repository } = await setup()

    const result = await resolveItems(parsed.order, repository)

    expect(result).toMatchObject({
      ok: true,
      items: [{ lookup: { status: 'unique' }, confirmReasons: ['low_confidence'] }],
    })
  })

  it.each<[string, Partial<ParsedItem>, boolean]>([
    ['confidence below 0.7', { confidence: 0.69 }, true],
    ['confidence of 0.7', { confidence: 0.7 }, false],
  ])('%s', async (_label, overrides, flagged) => {
    const { repository } = await setup()

    const result = await resolveOne(repository, item(overrides))

    expect(result.confirmReasons.includes('low_confidence')).toBe(flagged)
  })

  it.each<[string, Partial<ParsedItem>, boolean]>([
    ['10 kg', { measure: { value: 10, unit: 'kg' } }, false],
    ['10.5 kg', { measure: { value: 10.5, unit: 'kg' } }, true],
    ['12000 g', { measure: { value: 12000, unit: 'g' } }, true],
    ['3 x 5 kg', { measure: { value: 5, unit: 'kg' }, count: 3 }, true],
    ['20 units', { phrase: 'parle g', count: 20 }, false],
    ['21 units', { phrase: 'parle g', count: 21 }, true],
  ])('flags an unusual quantity: %s', async (_label, overrides, flagged) => {
    const { repository } = await setup()

    const result = await resolveOne(repository, item(overrides))

    expect(result.confirmReasons.includes('unusual_quantity')).toBe(flagged)
  })
})

describe('a number the model may have dropped', () => {
  type Said = [spokenText: string, phrase: string, extra?: Partial<ParsedItem>]
  const kg = { measure: { value: 1, unit: 'kg' } } as const
  const litres = { measure: { value: 2, unit: 'l' } } as const

  /** The `unclear_quantity` flags raised, which must come with no other change. */
  async function flags([spokenText, phrase, extra]: Said, intent: ParsedOrder['intent']) {
    const { repository } = await setup()
    const parsed = item({ spokenText, phrase, ...extra })
    const result = await resolveItems(
      order([structuredClone(parsed)], { intent }),
      repository,
    )
    if (!result.ok || !result.items[0]) throw new Error('expected one resolved item')
    // It only asks: no number is filled in.
    expect(result.items[0].item).toEqual(parsed)
    return result.items[0].confirmReasons.filter((reason) => reason === 'unclear_quantity')
  }

  it.each<Said>([
    // No count or size, but more words than the product.
    ['ek agarbatti', 'agarbatti'],
    ['do peela biscuit', 'peela biscuit'],
    ['agarbatti ek', 'agarbatti'],
    ['ek Parle-G', 'Parle-G'],
    ['ek chini wala', 'chini'],
    // A size with no count, and words on both sides of the product.
    ['do Safola do litre', 'Safola', litres],
    ['ek Surf ek kilo', 'Surf', kg],
    ['do Safola do litre wala', 'Safola', litres],
  ])('asks about "%s"', async (...said) => {
    for (const intent of ['add_items', 'change_quantity'] as const) {
      expect(await flags(said, intent), intent).toEqual(['unclear_quantity'])
    }
  })

  it.each<Said>([
    ['agarbatti', 'agarbatti'],
    ['Parle G', 'Parle-G'],
    ['Safola wala', 'Safola'],
    ['Safola waala wali', 'Safola'],
    ['सफोला वाला', 'सफोला'],
    ['ek kilo chini', 'chini', kg],
    ['chini do kilo', 'chini', kg],
    ['Safola do litre wala', 'Safola', litres],
    // A particle is not a word on that side.
    ['wala Safola do litre', 'Safola', litres],
    ['ek kilo chini wala', 'chini', kg],
    // A count was returned, so nothing seems to be missing.
    ['do Parle-G', 'Parle-G', { count: 2 }],
    ['do Safola do litre', 'Safola', { ...litres, count: 2 }],
  ])('does not ask about "%s"', async (...said) => {
    expect(await flags(said, 'add_items')).toEqual([])
  })

  it('does not check the quantity of a removal', async () => {
    expect(await flags(['ek agarbatti', 'agarbatti'], 'remove_item')).toEqual([])
    expect(await flags(['do Safola do litre', 'Safola', litres], 'remove_item')).toEqual([])
  })

  it('flags only once when the amount is also unclear for another reason', async () => {
    // Litres of a loose item sold by weight, with words on both sides.
    expect(await flags(['do chini do litre', 'chini', litres], 'add_items')).toEqual([
      'unclear_quantity',
    ])
  })

  it('asks about a match that only the parser proposed', async () => {
    const proposal = { productId: 'clinic-plus' }
    const said: Said = ['do Clinic shampoo', 'Clinic shampoo', { proposal }]

    expect(await flags(said, 'add_items')).toEqual(['unclear_quantity'])
  })
})

describe('quantityFor', () => {
  const loose = { saleType: 'loose', packSize: 1, unit: 'kg' } as const
  const bottle = { saleType: 'pack', packSize: 2, unit: 'l' } as const
  const packet = { saleType: 'pack', packSize: 1, unit: 'packet' } as const
  const looseEggs = { saleType: 'loose', packSize: 1, unit: 'piece' } as const

  it.each<[string, Parameters<typeof quantityFor>[0], Partial<ParsedItem>, object]>([
    ['loose weight', loose, { measure: { value: 2, unit: 'kg' } },
      { kind: 'amount', size: { value: 2, unit: 'kg' } }],
    ['two lots of a loose weight', loose, { measure: { value: 500, unit: 'g' }, count: 2 },
      { kind: 'amount', size: { value: 1000, unit: 'g' } }],
    ['loose with nothing said', loose, {}, { kind: 'amount', size: { value: 1, unit: 'kg' } }],
    ['loose with a bare count', loose, { count: 2 }, { kind: 'unclear' }],
    ['loose weight in litres', loose, { measure: { value: 2, unit: 'l' } }, { kind: 'unclear' }],
    ['loose pieces', looseEggs, { count: 6 },
      { kind: 'amount', size: { value: 6, unit: 'piece' } }],
    ['a pack with nothing said', packet, {}, { kind: 'packs', count: 1 }],
    ['a pack count', packet, { count: 2, countUnit: 'packet' }, { kind: 'packs', count: 2 }],
    ['a matching pack size', bottle, { measure: { value: 2000, unit: 'ml' }, count: 2 },
      { kind: 'packs', count: 2 }],
    ['a different pack size', bottle, { measure: { value: 5, unit: 'l' } }, { kind: 'unclear' }],
    ['an unknown unit', packet, { count: 1, unrecognizedUnit: true }, { kind: 'unclear' }],
  ])('%s', (_label, candidate, overrides, expected) => {
    expect(quantityFor(candidate, item(overrides))).toEqual(expected)
  })

  describe('packs measured in pieces', () => {
    const sixPack = { saleType: 'pack', packSize: 6, unit: 'piece' } as const
    const single = { saleType: 'pack', packSize: 1, unit: 'piece' } as const

    it.each<[string, number]>([
      ['one piece', 1],
      ['as many pieces as one pack holds', 6],
      ['a dozen pieces', 12],
      ['a number that does not divide into packs', 7],
    ])('does not read %s as a number of multi-piece packs', (_label, count) => {
      expect(quantityFor(sixPack, item({ count, countUnit: 'piece' }))).toEqual({
        kind: 'unclear',
      })
    })

    it.each<[string, Partial<ParsedItem>, number]>([
      ['a bare count', { count: 2 }, 2],
      ['a packet count', { count: 2, countUnit: 'packet' }, 2],
      ['nothing said', {}, 1],
    ])('still counts multi-piece packs for %s', (_label, overrides, packs) => {
      expect(quantityFor(sixPack, item(overrides))).toEqual({ kind: 'packs', count: packs })
    })

    it('still counts pieces as packs when each pack holds one', () => {
      expect(quantityFor(single, item({ count: 12, countUnit: 'piece' }))).toEqual({
        kind: 'packs',
        count: 12,
      })
    })
  })
})
