import { describe, expect, it } from 'vitest'
import { createLine } from '../../src/order/lines'
import { excludedCount, isLargeQuantity, lineTotalPaise, totalPaise } from '../../src/order/pricing'
import { setup } from '../catalogue/helpers'
import { ITEMS, resolveOne } from './fixtures'

const perKg = { pricePaise: 4500, packSize: 1, unit: 'kg' as const }
const pack = { pricePaise: 37000, packSize: 2, unit: 'l' as const }

describe('line totals', () => {
  it('multiplies packs by the pack price', () => {
    expect(lineTotalPaise(pack, { kind: 'packs', count: 3 })).toBe(111000)
  })

  it('converts a loose amount to the priced unit', () => {
    expect(lineTotalPaise(perKg, { kind: 'amount', size: { value: 250, unit: 'g' } })).toBe(1125)
    expect(lineTotalPaise(perKg, { kind: 'amount', size: { value: 2, unit: 'kg' } })).toBe(9000)
  })

  it('rounds each line to whole paise', () => {
    const odd = { pricePaise: 1000, packSize: 3, unit: 'piece' as const }

    expect(lineTotalPaise(odd, { kind: 'amount', size: { value: 1, unit: 'piece' } })).toBe(333)
  })
})

describe('running total', () => {
  it('counts only accepted lines', async () => {
    const { repository } = await setup()
    const items = [ITEMS.sugar1kg, ITEMS.parle2, ITEMS.safola2l, ITEMS.vimBar]
    const lines = await Promise.all(
      items.map(async (item, index) =>
        createLine(`line-${index}`, await resolveOne(item, repository), 'hi'),
      ),
    )

    expect(totalPaise(lines)).toBe(6500)
    expect(excludedCount(lines)).toBe(2)
    expect(totalPaise([])).toBe(0)
  })
})

describe('the large-quantity flag', () => {
  it('flags only more than 20 units, or more than 10 kg or litres', () => {
    const amount = (value: number, unit: 'g' | 'kg' | 'piece') =>
      ({ kind: 'amount', size: { value, unit } }) as const

    expect(isLargeQuantity(perKg, amount(10, 'kg'))).toBe(false)
    expect(isLargeQuantity(perKg, amount(10.5, 'kg'))).toBe(true)
    expect(isLargeQuantity(perKg, amount(500, 'g'))).toBe(false)
    expect(isLargeQuantity(perKg, amount(21, 'piece'))).toBe(true)
    expect(isLargeQuantity(pack, { kind: 'packs', count: 5 })).toBe(false)
    expect(isLargeQuantity(pack, { kind: 'packs', count: 6 })).toBe(true)
    expect(
      isLargeQuantity({ pricePaise: 100, packSize: 1, unit: 'packet' }, { kind: 'packs', count: 21 }),
    ).toBe(true)
  })
})
