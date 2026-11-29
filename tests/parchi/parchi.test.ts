/** The parchi's data and text. Real lookup on an in-memory database; no network. */
import { describe, expect, it } from 'vitest'
import { SHOP_NAME } from '../../src/config'
import { formatDateTime } from '../../src/i18n'
import { acceptLine, createLine } from '../../src/order/lines'
import { totalPaise } from '../../src/order/pricing'
import type { AcceptedLine, Line, Tab } from '../../src/order/types'
import { buildParchi, parchiText, sendBlocker } from '../../src/parchi/parchi'
import type { ParsedItem } from '../../src/parser/contract'
import { setup } from '../catalogue/helpers'
import { ITEMS, parsed, resolveOne } from '../order/fixtures'

const ISSUED = new Date(2026, 10, 29, 21, 5)

async function linesFor(...items: ParsedItem[]): Promise<Line[]> {
  const { repository } = await setup()
  return Promise.all(
    items.map(async (item, index) =>
      createLine(`line-${index}`, await resolveOne(item, repository), 'hi'),
    ),
  )
}

async function acceptedLine(item: ParsedItem = ITEMS.sugar1kg): Promise<AcceptedLine> {
  const [line] = await linesFor(item)
  if (line?.status !== 'accepted') throw new Error('not accepted')
  return line
}

const textOf = (lines: Line[]) => parchiText(buildParchi(lines, ISSUED))

describe('the parchi text', () => {
  it('lists each accepted line, then the total and the footer', async () => {
    const lines = await linesFor(ITEMS.sugar1kg, ITEMS.parle2)

    expect(textOf(lines)).toBe(
      [
        SHOP_NAME,
        formatDateTime(ISSUED),
        '',
        '1. Sugar',
        '   1 kg - ₹45',
        '2. Parle-G',
        '   2 × 1 packet - ₹20',
        '',
        'Total: ₹65',
        '',
        'List prepared by the shop',
      ].join('\n'),
    )
  })

  it('shows the date and the time', () => {
    expect(formatDateTime(ISSUED)).toMatch(/^29 Nov 2026, 9:05\s?pm$/i)
  })

  it('never calls itself a bill or a GST document', async () => {
    expect(textOf(await linesFor(ITEMS.sugar1kg))).not.toMatch(/bill|invoice|gst|receipt/i)
  })

  it('shows paise and Indian digit grouping', async () => {
    const sugar = await acceptedLine()
    const quarter: Line = {
      ...sugar,
      quantity: { kind: 'amount', size: { value: 250, unit: 'g' } },
    }
    const huge: Line = {
      ...sugar,
      id: 'huge',
      quantity: { kind: 'amount', size: { value: 3000, unit: 'kg' } },
    }

    const text = textOf([quarter, huge])

    expect(text).toContain('   250 g - ₹11.25')
    expect(text).toContain('   3000 kg - ₹1,35,000')
    expect(text).toContain('Total: ₹1,35,011.25')
  })

  it('uses the quantity the line has now', async () => {
    const sugar = await acceptedLine()

    expect(
      textOf([{ ...sugar, quantity: { kind: 'amount', size: { value: 2, unit: 'kg' } } }]),
    ).toContain('   2 kg - ₹90\n\nTotal: ₹90')
  })

  it('keeps the same product on separate lines', async () => {
    const text = textOf(await linesFor(ITEMS.sugar1kg, ITEMS.sugar1kg))

    expect(text).toContain('1. Sugar\n   1 kg - ₹45\n2. Sugar\n   1 kg - ₹45')
    expect(text).toContain('Total: ₹90')
  })

  it('keeps a product name on one line', async () => {
    const sugar = await acceptedLine()
    const odd: Line = {
      ...sugar,
      candidate: { ...sugar.candidate, localNames: { en: '  Gur\n\t& "Mishri" {total} $& ' } },
    }

    expect(textOf([odd])).toContain('1. Gur & "Mishri" {total} $&\n')
  })

  it('does not cut off a very long parchi', async () => {
    const sugar = await acceptedLine()
    const lines = Array.from({ length: 100 }, (_, index) => ({ ...sugar, id: `line-${index}` }))

    const text = textOf(lines)

    expect(text.match(/^\d+\. Sugar$/gm)).toHaveLength(100)
    expect(text).toContain('100. Sugar\n   1 kg - ₹45\n\nTotal: ₹4,500')
    expect(text.endsWith('List prepared by the shop')).toBe(true)
  })
})

describe('what goes on the parchi', () => {
  it('leaves out yellow and red lines, and counts them', async () => {
    const lines = await linesFor(ITEMS.sugar1kg, ITEMS.safola2l, ITEMS.vimBar, ITEMS.parle2)
    expect(lines.map((line) => line.status)).toEqual([
      'accepted',
      'pending',
      'unmatched',
      'accepted',
    ])

    const parchi = buildParchi(lines, ISSUED)

    expect(parchi.items.map((item) => item.name)).toEqual(['Sugar', 'Parle-G'])
    expect(parchi.excluded).toBe(2)
    expect(parchi.totalPaise).toBe(totalPaise(lines))
    expect(parchiText(parchi)).not.toMatch(/safola|vim|not included/i)
  })

  it('leaves out a yellow line while its choice is being saved', async () => {
    const { repository } = await setup()
    const line = createLine('line-0', await resolveOne(ITEMS.safola2l, repository), 'hi')
    if (line.status !== 'pending' || line.resolved.lookup.status !== 'needs_choice') {
      throw new Error('not a choice')
    }
    const picked = {
      candidate: line.resolved.lookup.candidates[0],
      addedBy: 'owner_chosen' as const,
    }
    expect(acceptLine({ ...line, picked }).ok).toBe(true)

    const parchi = buildParchi([{ ...line, picked, saving: true }], ISSUED)

    expect(parchi.items).toEqual([])
    expect(parchi.excluded).toBe(1)
  })

  it('has no items for an empty order', () => {
    expect(buildParchi([], ISSUED)).toEqual({
      issuedAt: ISSUED,
      items: [],
      totalPaise: 0,
      excluded: 0,
      customerName: null,
    })
  })
})

describe('the customer name', () => {
  it('is one line above the items', async () => {
    const text = parchiText(buildParchi(await linesFor(ITEMS.sugar1kg), ISSUED, 'Sharma ji'))

    expect(text.split('\n').slice(0, 5)).toEqual([
      SHOP_NAME,
      formatDateTime(ISSUED),
      'For: Sharma ji',
      '',
      '1. Sugar',
    ])
  })

  it('stays on one line, and is not read as a template', () => {
    const parchi = buildParchi([], ISSUED, '  Anita\n Verma {name} $& ')

    expect(parchiText(parchi)).toContain('\nFor: Anita Verma {name} $&\n')
  })
})

describe('when sending is blocked', () => {
  const tabWith = (lines: Line[], parsing = false): Pick<Tab, 'id' | 'lines' | 'parsing'> => ({
    id: 'tab-1',
    lines,
    parsing,
  })
  const session = (tabId: string, status: 'starting' | 'listening' | 'transcribing') => ({
    tabId,
    status,
    since: 0,
  })

  it('allows a parchi with an accepted line, even beside unresolved ones', async () => {
    const lines = await linesFor(ITEMS.sugar1kg, ITEMS.safola2l, ITEMS.vimBar)

    expect(sendBlocker(tabWith(lines), null)).toBeNull()
  })

  it('blocks when no line is accepted', async () => {
    const lines = await linesFor(ITEMS.safola2l, ITEMS.vimBar)

    expect(sendBlocker(tabWith(lines), null)).toBe('nothing')
    expect(sendBlocker(tabWith([]), null)).toBe('nothing')
  })

  it('blocks while this tab may still get items', async () => {
    const tab = tabWith([await acceptedLine()])

    expect(sendBlocker({ ...tab, parsing: true }, null)).toBe('adding')
    for (const status of ['starting', 'listening', 'transcribing'] as const) {
      expect(sendBlocker(tab, session('tab-1', status))).toBe('adding')
    }
  })

  it('blocks while the mic is open for another tab, but not once it is writing', async () => {
    const tab = tabWith([await acceptedLine()])

    expect(sendBlocker(tab, session('tab-2', 'starting'))).toBe('mic_on')
    expect(sendBlocker(tab, session('tab-2', 'listening'))).toBe('mic_on')
    expect(sendBlocker(tab, session('tab-2', 'transcribing'))).toBeNull()
  })

  it('blocks while a green card is being changed or removed', async () => {
    const line = await acceptedLine()
    const other = await acceptedLine(parsed('do Parle-G', 'Parle-G', { count: 2 }))

    for (const panel of ['quantity', 'removal'] as const) {
      expect(sendBlocker(tabWith([other, { ...line, panel }]), null)).toBe('editing')
    }
  })
})
