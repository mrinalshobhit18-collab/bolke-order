import { describe, expect, it } from 'vitest'
import type { ParsedItem } from '../../src/parser/contract'
import {
  acceptLine,
  createLine,
  needsOwnerQuantity,
  offeredCandidates,
  readEntry,
  selectionFor,
  unitChoices,
} from '../../src/order/lines'
import type { Line, PendingLine } from '../../src/order/types'
import { GOLD_2L, TOTAL_2L, setup } from '../catalogue/helpers'
import { ITEMS, resolveOne } from './fixtures'

async function lineFor(item: ParsedItem) {
  const { repository } = await setup()
  return createLine('line-1', await resolveOne(item, repository), 'hi')
}

function pending(line: Line): PendingLine {
  if (line.status !== 'pending') throw new Error(`expected pending, got ${line.status}`)
  return line
}

function pick(line: PendingLine, productId: string): PendingLine {
  const candidate = offeredCandidates(line.resolved.lookup).find(
    (item) => item.productId === productId,
  )
  if (!candidate) throw new Error(`${productId} was not offered`)
  return { ...line, picked: { candidate, addedBy: 'owner_chosen' } }
}

const oneKg = { kind: 'amount', size: { value: 1, unit: 'kg' } } as const

describe('createLine', () => {
  it('makes a green line for a confident unique match', async () => {
    const line = await lineFor(ITEMS.sugar1kg)

    expect(line).toMatchObject({
      status: 'accepted',
      quantity: oneKg,
      provenance: {
        productId: 'sugar',
        variantId: 'sugar--1kg',
        query: { phrase: 'chini' },
        spokenText: 'ek kilo chini',
        lang: 'hi',
        addedBy: 'auto_unique',
      },
    })
  })

  it('makes a red line when nothing matches', async () => {
    expect((await lineFor(ITEMS.vimBar)).status).toBe('unmatched')
  })

  it.each([
    ['a choice', ITEMS.safola2l, 'not_unique'],
    ['a parser-only match', ITEMS.mithai, 'not_unique'],
    ['low confidence', ITEMS.sugarUnsure, 'low_confidence'],
    ['an unknown unit', ITEMS.sugarUnknownUnit, 'unrecognized_unit'],
    ['a missed number', ITEMS.sugarNumberMissed, 'unclear_quantity'],
    ['an unusual quantity', ITEMS.sugar50kg, 'unusual_quantity'],
  ])('makes a yellow line for %s, with nothing typed in', async (_name, item, reason) => {
    const line = pending(await lineFor(item))

    expect(line.resolved.confirmReasons).toContain(reason)
    expect(line.entry).toBeNull()
  })

  it('pre-picks the product only when there is no product question', async () => {
    expect(pending(await lineFor(ITEMS.sugarNumberMissed)).picked?.candidate.productId).toBe(
      'sugar',
    )
    expect(pending(await lineFor(ITEMS.sugarUnsure)).picked).toBeNull()
    expect(pending(await lineFor(ITEMS.mithai)).picked).toBeNull()
    expect(pending(await lineFor(ITEMS.safola2l)).picked).toBeNull()
  })

  it('offers every candidate of a choice', async () => {
    const line = pending(await lineFor(ITEMS.safola2l))

    expect(offeredCandidates(line.resolved.lookup).map((item) => item.variantId)).toEqual([
      GOLD_2L.variantId,
      TOTAL_2L.variantId,
    ])
  })
})

describe('the quantity gate', () => {
  it('refuses a flagged item even though quantityFor has a default', async () => {
    const line = pending(await lineFor(ITEMS.sugarNumberMissed))

    expect(acceptLine(line)).toEqual({ ok: false, needs: 'quantity' })
    expect(acceptLine(line, { unusualConfirmed: true })).toEqual({ ok: false, needs: 'quantity' })
  })

  it('accepts a flagged item with the quantity the owner entered', async () => {
    const line = pending(await lineFor(ITEMS.sugarNumberMissed))
    const ownerQuantity = { kind: 'amount', size: { value: 2, unit: 'kg' } } as const

    expect(acceptLine(line, { ownerQuantity })).toMatchObject({
      ok: true,
      line: { status: 'accepted', quantity: ownerQuantity },
    })
  })

  it('asks which product first', async () => {
    const line = pending(await lineFor(ITEMS.safola2l))

    expect(acceptLine(line, { ownerQuantity: { kind: 'packs', count: 1 } })).toEqual({
      ok: false,
      needs: 'product',
    })
  })

  it('accepts a picked pack when the quantity is clear', async () => {
    const line = pick(pending(await lineFor(ITEMS.safola2l)), 'safola-gold')

    expect(acceptLine(line)).toMatchObject({
      ok: true,
      line: {
        quantity: { kind: 'packs', count: 1 },
        provenance: { ...GOLD_2L, addedBy: 'owner_chosen' },
      },
    })
  })

  it('catches a quantity that becomes unclear only after the choice', async () => {
    const choice = pending(await lineFor(ITEMS.atta1kg))
    expect(choice.resolved.confirmReasons).not.toContain('unclear_quantity')

    const packed = pick(choice, 'aashirvaad-atta')

    expect(needsOwnerQuantity(packed.resolved, packed.picked!.candidate)).toBe(true)
    expect(acceptLine(packed)).toEqual({ ok: false, needs: 'quantity' })
    expect(acceptLine(pick(choice, 'atta-loose'))).toMatchObject({ ok: true })
  })

  it('refuses an unknown unit', async () => {
    const line = pending(await lineFor(ITEMS.sugarUnknownUnit))

    expect(acceptLine(line)).toEqual({ ok: false, needs: 'quantity' })
  })

  it('waits for a yes on an unusual quantity', async () => {
    const line = pending(await lineFor(ITEMS.sugar50kg))

    expect(acceptLine(line)).toEqual({ ok: false, needs: 'unusual' })
    expect(acceptLine(line, { unusualConfirmed: true })).toMatchObject({
      ok: true,
      line: { quantity: { kind: 'amount', size: { value: 50, unit: 'kg' } } },
    })
  })

  it('does not ask again about a quantity the owner entered', async () => {
    const line = pending(await lineFor(ITEMS.sugar50kg))
    const ownerQuantity = { kind: 'amount', size: { value: 60, unit: 'kg' } } as const

    expect(acceptLine(line, { ownerQuantity })).toMatchObject({
      ok: true,
      line: { quantity: ownerQuantity },
    })
  })

  it('refuses a line whose lookup is out of date', async () => {
    const line = pick(pending(await lineFor(ITEMS.safola2l)), 'safola-gold')

    expect(acceptLine({ ...line, stale: 'refreshing' })).toEqual({ ok: false, needs: 'product' })
  })
})

describe('selectionFor', () => {
  it('sends the exact query and every offered item', async () => {
    const line = pick(pending(await lineFor(ITEMS.safola2l)), 'safola-total')

    expect(selectionFor(line)).toEqual({
      query: line.resolved.lookup.query,
      lang: 'hi',
      chosen: TOTAL_2L,
      offered: [GOLD_2L, TOTAL_2L],
    })
    expect(line.resolved.lookup.query).toEqual({
      phrase: 'Safola',
      size: { value: 2, unit: 'l' },
    })
  })

  it('teaches nothing when only the quantity was asked about', async () => {
    expect(selectionFor(pending(await lineFor(ITEMS.sugarNumberMissed)))).toBeNull()
    expect(selectionFor(pending(await lineFor(ITEMS.sugar50kg)))).toBeNull()
  })
})

describe('the quantity editor', () => {
  it('offers only units of the same kind as the product', async () => {
    const sugar = pending(await lineFor(ITEMS.sugarNumberMissed)).picked!.candidate

    expect(unitChoices(sugar)).toEqual(['kg', 'g'])
  })

  it('reads amounts and refuses unusable ones', async () => {
    const sugar = pending(await lineFor(ITEMS.sugarNumberMissed)).picked!.candidate

    expect(readEntry(sugar, { value: ' 1.5 ', unit: 'kg' })).toEqual({
      kind: 'amount',
      size: { value: 1.5, unit: 'kg' },
    })
    for (const value of ['', '0', '-1', '1,5', 'two', 'Infinity', '1e3']) {
      expect(readEntry(sugar, { value, unit: 'kg' })).toBeNull()
    }
    expect(readEntry(sugar, { value: '1', unit: 'l' })).toBeNull()
  })

  it('takes only whole packs', async () => {
    const choice = pick(pending(await lineFor(ITEMS.safola2l)), 'safola-gold')
    const gold = choice.picked!.candidate

    expect(readEntry(gold, { value: '3', unit: 'l' })).toEqual({ kind: 'packs', count: 3 })
    expect(readEntry(gold, { value: '1.5', unit: 'l' })).toBeNull()
  })
})
