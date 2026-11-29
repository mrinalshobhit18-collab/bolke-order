// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ITEMS } from '../order/fixtures'
import { card, findCard, inCard, start, total } from './helpers'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

type Screen = Awaited<ReturnType<typeof start>>

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const tab = (number: number) => screen.getByRole('tab', { name: new RegExp(`^Parchi ${number}`) })
const progress = () => screen.queryByTestId('packed-progress')?.textContent ?? null
const preview = () => screen.getByTestId('parchi-preview').textContent
const link = () => screen.queryByRole<HTMLAnchorElement>('link', { name: 'Open WhatsApp' })
const printed = () => document.querySelector('.print-sheet')!.innerHTML
const reminder = () => screen.queryByTestId('packing-reminder')

async function filled(items = [ITEMS.sugar1kg, ITEMS.parle2]): Promise<Screen> {
  const app = await start({ x: items })
  await app.type('x')
  await findCard('Sugar')
  return app
}

const mark = (app: Screen, name: string) =>
  app.user.click(inCard(name).getByRole('button', { name: 'Mark packed' }))

const unmark = (app: Screen, name: string) =>
  app.user.click(inCard(name).getByRole('button', { name: 'Undo packed' }))

const openSend = (app: Screen) => app.user.click(button('Send parchi'))

async function changeQuantity(app: Screen, name: string, value: string) {
  await app.user.click(inCard(name).getByRole('button', { name: 'Change quantity' }))
  const box = inCard(name).getByRole('textbox', { name: 'Amount' })
  await app.user.clear(box)
  await app.user.type(box, value)
  await app.user.click(inCard(name).getByRole('button', { name: 'Confirm quantity' }))
}

describe('ticking off a green card', () => {
  it('marks it packed and back again, in words as well as in style', async () => {
    const app = await filled()

    await mark(app, 'Sugar')

    expect(card('Sugar').classList.contains('packed')).toBe(true)
    expect(card('Sugar').dataset.status).toBe('accepted')
    expect(inCard('Sugar').getByText('✓ Packed')).toBeTruthy()
    expect(inCard('Sugar').queryByText('Added')).toBeNull()
    expect(card('Parle-G').classList.contains('packed')).toBe(false)

    await unmark(app, 'Sugar')

    expect(card('Sugar').classList.contains('packed')).toBe(false)
    expect(inCard('Sugar').getByText('Added')).toBeTruthy()
    expect(inCard('Sugar').getByRole('button', { name: 'Mark packed' })).toBeTruthy()
  })

  it('does nothing for a tap elsewhere on the card', async () => {
    const app = await filled()

    await app.user.click(inCard('Sugar').getByRole('heading', { name: 'Sugar' }))

    expect(card('Sugar').classList.contains('packed')).toBe(false)
  })

  it('keeps the cards in their order', async () => {
    const app = await filled()
    const names = () =>
      screen.getAllByRole('listitem').map((item) => item.getAttribute('aria-label'))
    const before = names()

    await mark(app, 'Sugar')

    expect(names()).toEqual(before)
  })

  it('is not offered on yellow or red cards, until they are resolved', async () => {
    const app = await filled([ITEMS.sugar1kg, ITEMS.safola2l, ITEMS.vimBar])

    expect(screen.getAllByRole('button', { name: 'Mark packed' })).toHaveLength(1)
    expect(inCard('Safola').queryByRole('button', { name: 'Mark packed' })).toBeNull()
    expect(inCard('Vim bar').queryByRole('button', { name: 'Mark packed' })).toBeNull()

    await app.user.click(inCard('Safola').getByRole('button', { name: /Gold/ }))
    await findCard('Safola Gold')

    expect(inCard('Safola Gold').getByRole('button', { name: 'Mark packed' })).toBeTruthy()
  })

  it('writes nothing and calls nothing', async () => {
    const app = await filled()
    const markUsed = vi.spyOn(app.customers, 'markUsed')

    await mark(app, 'Sugar')
    await unmark(app, 'Sugar')

    expect(app.parseOrder).toHaveBeenCalledTimes(1)
    expect(app.recordSelection).not.toHaveBeenCalled()
    expect(app.recordRemoval).not.toHaveBeenCalled()
    expect(markUsed).not.toHaveBeenCalled()
  })
})

describe('the packed count', () => {
  it('is hidden with no green card', async () => {
    const app = await start({ x: [ITEMS.vimBar] })
    expect(progress()).toBeNull()

    await app.type('x')
    await findCard('Vim bar')

    expect(progress()).toBeNull()
  })

  it('says none, some and all', async () => {
    const app = await filled()
    expect(progress()).toBe('Nothing packed yet')

    await mark(app, 'Sugar')
    expect(progress()).toBe('1 of 2 packed')

    await mark(app, 'Parle-G')
    expect(progress()).toBe('All added items packed ✓')

    await unmark(app, 'Sugar')
    expect(progress()).toBe('1 of 2 packed')
  })

  it('does not count cards that are not in the order', async () => {
    const app = await filled([ITEMS.sugar1kg, ITEMS.safola2l, ITEMS.vimBar])

    await mark(app, 'Sugar')

    expect(progress()).toBe('All added items packed ✓')
    expect(screen.getByText('2 not included')).toBeTruthy()
  })

  it('sits with the total in the header', async () => {
    await filled()

    expect(screen.getByTestId('packed-progress').closest('header .total')).not.toBeNull()
  })
})

describe('edits to a packed card', () => {
  it('un-packs it when the quantity changes', async () => {
    const app = await filled()
    await mark(app, 'Sugar')

    await changeQuantity(app, 'Sugar', '2')

    expect(card('Sugar').classList.contains('packed')).toBe(false)
    expect(progress()).toBe('Nothing packed yet')
  })

  it('stays packed when the same quantity is confirmed', async () => {
    const app = await filled()
    await mark(app, 'Sugar')

    await changeQuantity(app, 'Sugar', '1')

    expect(card('Sugar').classList.contains('packed')).toBe(true)
  })

  it('stays packed through a cancelled edit and a kept item', async () => {
    const app = await filled()
    await mark(app, 'Sugar')

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Change quantity' }))
    expect(inCard('Sugar').queryByRole('button', { name: /packed/ })).toBeNull()
    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Cancel' }))

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Remove' }))
    expect(inCard('Sugar').queryByRole('button', { name: /packed/ })).toBeNull()
    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Keep item' }))

    expect(card('Sugar').classList.contains('packed')).toBe(true)
    expect(progress()).toBe('1 of 2 packed')
  })

  it('drops out of the count when removed', async () => {
    const app = await filled()
    await mark(app, 'Sugar')

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Remove' }))
    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Added twice' }))

    await vi.waitFor(() => expect(progress()).toBe('Nothing packed yet'))
    expect(screen.queryByRole('listitem', { name: 'Sugar' })).toBeNull()
  })
})

describe('tabs', () => {
  it('keep their own ticks', async () => {
    const app = await filled()
    await mark(app, 'Sugar')

    await app.user.click(button('New parchi'))
    expect(progress()).toBeNull()
    await app.type('x')
    await findCard('Sugar')
    expect(card('Sugar').classList.contains('packed')).toBe(false)
    await mark(app, 'Parle-G')

    await app.user.click(tab(1))

    expect(card('Sugar').classList.contains('packed')).toBe(true)
    expect(card('Parle-G').classList.contains('packed')).toBe(false)
    expect(progress()).toBe('1 of 2 packed')
  })
})

describe('packing and the parchi', () => {
  it('changes neither the total, the message, the link nor the print', async () => {
    const app = await filled()
    await openSend(app)
    const before = { total: total(), text: preview(), href: link()!.href, print: printed() }

    await mark(app, 'Sugar')
    await mark(app, 'Parle-G')

    expect({ total: total(), text: preview(), href: link()!.href, print: printed() }).toEqual(
      before,
    )
    expect(preview()).not.toMatch(/packed/i)
    expect(printed()).not.toMatch(/packed/i)
  })
})

describe('the unpacked reminder in the Send panel', () => {
  it('is not shown before the panel is opened', async () => {
    await filled()

    expect(reminder()).toBeNull()
  })

  it('counts what is left, and goes when everything is packed', async () => {
    const app = await filled()
    await openSend(app)
    expect(reminder()!.textContent).toContain('2 items not yet packed')

    await mark(app, 'Sugar')
    expect(reminder()!.textContent).toContain('1 item not yet packed')

    await mark(app, 'Parle-G')
    expect(reminder()).toBeNull()
  })

  it('never blocks sending or printing', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const app = await start({ x: [ITEMS.sugar1kg, ITEMS.parle2] })
    await app.type('x')
    await findCard('Sugar')

    expect(button('Send parchi').disabled).toBe(false)
    await openSend(app)

    expect(reminder()).not.toBeNull()
    expect(link()).not.toBeNull()
    await app.user.click(button('Print'))
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('is never part of the message or the print', async () => {
    const app = await filled()
    await openSend(app)

    expect(preview()).not.toMatch(/packed/i)
    expect(decodeURIComponent(link()!.href)).not.toMatch(/packed/i)
    expect(printed()).not.toMatch(/packed/i)
  })

  it('can be dismissed, and stays dismissed while the panel is open', async () => {
    const app = await filled()
    await openSend(app)
    await mark(app, 'Sugar')
    const href = link()!.href

    await app.user.click(button('Dismiss reminder'))

    expect(reminder()).toBeNull()
    expect(link()!.href).toBe(href)
    expect(progress()).toBe('1 of 2 packed')
    await unmark(app, 'Sugar')
    expect(reminder()).toBeNull()
  })

  it('comes back when the panel is opened again', async () => {
    const app = await filled()
    await openSend(app)
    await app.user.click(button('Dismiss reminder'))

    await app.user.click(button('Close'))
    await openSend(app)

    expect(reminder()).not.toBeNull()
  })
})
