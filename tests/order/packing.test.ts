import { describe, expect, it } from 'vitest'
import type { ParsedItem } from '../../src/parser/contract'
import { acceptLine, createLine, offeredCandidates } from '../../src/order/lines'
import { packingProgress, withQuantity } from '../../src/order/packing'
import { excludedCount, totalPaise } from '../../src/order/pricing'
import { counterReducer, initialState } from '../../src/order/reducer'
import type { CounterAction } from '../../src/order/reducer'
import type { AcceptedLine, CounterState, Line, LineQuantity } from '../../src/order/types'
import { buildParchi, parchiText, sendBlocker } from '../../src/parchi/parchi'
import { setup } from '../catalogue/helpers'
import { ITEMS, resolveOne } from './fixtures'

async function lineFor(item: ParsedItem, id = 'line-1'): Promise<Line> {
  const { repository } = await setup()
  return createLine(id, await resolveOne(item, repository), 'hi')
}

async function acceptedLine(item: ParsedItem = ITEMS.sugar1kg, id = 'line-1') {
  const line = await lineFor(item, id)
  if (line.status !== 'accepted') throw new Error(`expected accepted, got ${line.status}`)
  return line
}

const run = (state: CounterState, ...actions: CounterAction[]) =>
  actions.reduce(counterReducer, state)

const withLines = (state: CounterState, tabId: string, lines: Line[]) =>
  run(state, { type: 'parse_finished', tabId, text: '', lines, notice: null })

const pack = (tabId: string, lineId: string, packed = true): CounterAction => ({
  type: 'line_packed',
  tabId,
  lineId,
  packed,
})

const packedFlags = (lines: readonly Line[]) =>
  lines.map((line) => (line.status === 'accepted' ? line.packed : null))

describe('a new line', () => {
  it('starts unpacked when accepted automatically', async () => {
    expect((await acceptedLine()).packed).toBe(false)
  })

  it('starts unpacked when the owner answers a yellow card', async () => {
    const line = await lineFor(ITEMS.safola2l)
    if (line.status !== 'pending') throw new Error('expected pending')
    const candidate = offeredCandidates(line.resolved.lookup)[0]!

    const accepted = acceptLine({ ...line, picked: { candidate, addedBy: 'owner_chosen' } })

    expect(accepted).toMatchObject({ ok: true, line: { packed: false } })
  })
})

describe('line_packed', () => {
  it('packs and un-packs a line, and repeating it changes nothing', async () => {
    const start = initialState()
    const tabId = start.activeTabId
    const state = withLines(start, tabId, [await acceptedLine()])

    const packed = run(state, pack(tabId, 'line-1'))
    expect(packedFlags(packed.tabs[0]!.lines)).toEqual([true])
    expect(run(packed, pack(tabId, 'line-1'))).toEqual(packed)

    expect(run(packed, pack(tabId, 'line-1', false))).toEqual(state)
  })

  it('changes only the packed flag', async () => {
    const start = initialState()
    const tabId = start.activeTabId
    const line = await acceptedLine()

    const state = run(withLines(start, tabId, [line]), pack(tabId, 'line-1'))

    expect(state.tabs[0]!.lines[0]).toEqual({ ...line, packed: true })
  })

  it.each([
    ['yellow', ITEMS.safola2l],
    ['red', ITEMS.vimBar],
  ])('does nothing to a %s card', async (_colour, item) => {
    const start = initialState()
    const tabId = start.activeTabId
    const state = withLines(start, tabId, [await lineFor(item)])

    expect(run(state, pack(tabId, 'line-1'))).toEqual(state)
  })

  it('does nothing for a line or tab that is gone', async () => {
    const start = initialState()
    const tabId = start.activeTabId
    const state = withLines(start, tabId, [await acceptedLine()])

    expect(run(state, pack(tabId, 'gone'), pack('gone', 'line-1'))).toEqual(state)
  })

  it('stays in its own tab', async () => {
    const two = run(initialState(), { type: 'tab_added' })
    const [a, b] = two.tabs.map((tab) => tab.id) as [string, string]
    const filled = withLines(withLines(two, a, [await acceptedLine()]), b, [
      await acceptedLine(ITEMS.sugar1kg, 'line-2'),
    ])

    const state = run(filled, pack(a, 'line-1'), pack(a, 'line-2'))

    expect(packedFlags(state.tabs[0]!.lines)).toEqual([true])
    expect(state.tabs[1]).toEqual(filled.tabs[1])
  })
})

describe('packingProgress', () => {
  it('is zero of zero with no lines', () => {
    expect(packingProgress([])).toEqual({ packed: 0, total: 0 })
  })

  it('counts accepted lines only', async () => {
    const sugar = await acceptedLine()
    const parle = await acceptedLine(ITEMS.parle2, 'line-2')
    const others = [await lineFor(ITEMS.safola2l, 'p'), await lineFor(ITEMS.vimBar, 'u')]

    expect(packingProgress([sugar, parle, ...others])).toEqual({ packed: 0, total: 2 })
    expect(packingProgress([{ ...sugar, packed: true }, parle, ...others])).toEqual({
      packed: 1,
      total: 2,
    })
    expect(
      packingProgress([
        { ...sugar, packed: true },
        { ...parle, packed: true },
        ...others,
      ]),
    ).toEqual({ packed: 2, total: 2 })
  })
})

describe('withQuantity', () => {
  const kg = (value: number): LineQuantity => ({ kind: 'amount', size: { value, unit: 'kg' } })
  const grams = (value: number): LineQuantity => ({
    kind: 'amount',
    size: { value, unit: 'g' },
  })
  const packs = (count: number): LineQuantity => ({ kind: 'packs', count })

  const packedAt = async (quantity: LineQuantity): Promise<AcceptedLine> => ({
    ...(await acceptedLine()),
    quantity,
    packed: true,
    panel: 'quantity',
    entry: { value: '1', unit: 'kg' },
  })

  it.each([
    ['more', kg(1), kg(2)],
    ['less', kg(2), kg(1)],
    ['the same number in another unit', kg(1), grams(1)],
    ['a new pack count', packs(2), packs(3)],
  ])('un-packs for %s', async (_name, before, after) => {
    const line = withQuantity(await packedAt(before), after)

    expect(line).toMatchObject({ quantity: after, packed: false })
  })

  it.each([
    ['the same value', kg(1), kg(1)],
    ['1 kg entered as 1000 g', kg(1), grams(1000)],
    ['the same pack count', packs(2), packs(2)],
  ])('stays packed for %s', async (_name, before, after) => {
    const line = withQuantity(await packedAt(before), after)

    expect(line).toMatchObject({ quantity: after, packed: true })
  })

  it('never packs an unpacked line', async () => {
    const line = { ...(await packedAt(kg(1))), packed: false }

    expect(withQuantity(line, kg(1)).packed).toBe(false)
  })

  it('closes the editor and keeps how the product was matched', async () => {
    const before = await packedAt(kg(1))

    const line = withQuantity(before, kg(2))

    expect(line).toMatchObject({ panel: 'none', entry: null })
    expect(line.provenance).toBe(before.provenance)
  })
})

describe('packing never reaches the order or the parchi', () => {
  it('gives the same totals, parchi, text and send rules', async () => {
    const lines = [
      await acceptedLine(),
      await acceptedLine(ITEMS.parle2, 'line-2'),
      await lineFor(ITEMS.safola2l, 'line-3'),
    ]
    const packed = lines.map((line) =>
      line.status === 'accepted' ? { ...line, packed: true } : line,
    )
    const issuedAt = new Date(Date.UTC(2026, 10, 29, 12))
    const tab = { id: 'tab-1', parsing: false }

    expect(totalPaise(packed)).toBe(totalPaise(lines))
    expect(excludedCount(packed)).toBe(excludedCount(lines))
    expect(buildParchi(packed, issuedAt)).toEqual(buildParchi(lines, issuedAt))
    expect(parchiText(buildParchi(packed, issuedAt))).toBe(
      parchiText(buildParchi(lines, issuedAt)),
    )
    expect(sendBlocker({ ...tab, lines: packed }, null)).toBeNull()
    expect(sendBlocker({ ...tab, lines }, null)).toBeNull()
  })
})
