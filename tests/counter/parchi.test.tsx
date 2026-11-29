// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHOP_NAME } from '../../src/config'
import type { ParseResult } from '../../src/parser/contract'
import { ITEMS } from '../order/fixtures'
import { findCard, inCard, ok, start } from './helpers'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

type Screen = Awaited<ReturnType<typeof start>>

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const sendButton = () => button('Send parchi')
const noSendButton = () => screen.queryByRole('button', { name: 'Send parchi' })
const preview = () => screen.queryByTestId('parchi-preview')?.textContent ?? null
const phone = () => screen.getByRole<HTMLInputElement>('textbox', { name: /Customer phone/ })
const link = () => screen.queryByRole<HTMLAnchorElement>('link', { name: 'Open WhatsApp' })
const message = () => decodeURIComponent(link()!.href.split('?text=')[1]!)
const tab = (number: number) => screen.getByRole('tab', { name: new RegExp(`^Parchi ${number}`) })

/** A parchi with a card for each item, with the Send panel open. */
async function opened(items = [ITEMS.sugar1kg, ITEMS.parle2]): Promise<Screen> {
  const app = await start({ x: items })
  await app.type('x')
  await findCard('Sugar')
  await app.user.click(sendButton())
  return app
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { reply: () => promise, resolve }
}

describe('sending a parchi', () => {
  it('is not offered for a parchi with no cards', async () => {
    await start({})

    expect(noSendButton()).toBeNull()
  })

  it('shows the exact message before anything is opened', async () => {
    const windowOpen = vi.spyOn(window, 'open')

    await opened()

    expect(preview()).toContain('1. Sugar\n   1 kg - ₹45\n2. Parle-G\n   2 × 1 packet - ₹20')
    expect(preview()).toContain('Total: ₹65')
    expect(message()).toBe(preview())
    expect(windowOpen).not.toHaveBeenCalled()
  })

  it('is a link that the owner taps, and lets WhatsApp pick the contact', async () => {
    await opened()

    expect(link()!.href.startsWith('https://wa.me/?text=')).toBe(true)
    expect(link()!.target).toBe('_blank')
    expect(link()!.rel).toBe('noopener noreferrer')
    expect(screen.getByText('Choose the contact in WhatsApp.')).toBeTruthy()
  })

  it('goes to a typed number, shown large for checking', async () => {
    const app = await opened()

    await app.user.type(phone(), '098765 43210')

    expect(link()!.href.startsWith('https://wa.me/919876543210?text=')).toBe(true)
    expect(screen.getByText('Sending to +91 98765 43210').tagName).toBe('STRONG')
    expect(phone().type).toBe('tel')
  })

  it('has no link while the number is wrong, and works again once cleared', async () => {
    const app = await opened()

    await app.user.type(phone(), '98765')

    expect(link()).toBeNull()
    expect(button('Open WhatsApp').disabled).toBe(true)
    expect(screen.getByText(/Enter a 10-digit Indian mobile number/)).toBeTruthy()

    await app.user.clear(phone())

    expect(link()!.href.startsWith('https://wa.me/?text=')).toBe(true)
  })

  it('does not log the number or the parchi', async () => {
    const logs = (['log', 'info', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level),
    )
    const app = await opened()

    await app.user.type(phone(), '9876543210')

    const written = JSON.stringify(logs.flatMap((log) => log.mock.calls))
    expect(written).not.toMatch(/9876543210|Total: /)
    expect(written).not.toContain(SHOP_NAME)
  })

  it('closes without changing the order', async () => {
    const app = await opened()

    await app.user.click(button('Close'))

    expect(preview()).toBeNull()
    expect(link()).toBeNull()
    expect(sendButton().disabled).toBe(false)
    expect(inCard('Sugar').getByText('Added')).toBeTruthy()
  })
})

describe('lines that are not included', () => {
  it('says nothing when every line is included', async () => {
    await opened()

    expect(screen.queryByText(/items? not included/)).toBeNull()
  })

  it('says that one item is left out, and keeps it out of the message', async () => {
    await opened([ITEMS.sugar1kg, ITEMS.vimBar])

    expect(screen.getByText('1 item not included')).toBeTruthy()
    expect(message()).not.toMatch(/vim|not included/i)
  })

  it('counts yellow and red lines together', async () => {
    await opened([ITEMS.sugar1kg, ITEMS.safola2l, ITEMS.vimBar])

    expect(screen.getByText('2 items not included')).toBeTruthy()
    expect(message()).not.toMatch(/safola|vim/i)
    expect(message()).toContain('Total: ₹45')
  })

  it('cannot send when nothing is accepted, and says why', async () => {
    const app = await start({ x: [ITEMS.safola2l, ITEMS.vimBar] })
    await app.type('x')
    await findCard('Vim bar')

    expect(sendButton().disabled).toBe(true)
    expect(screen.getByText('No added items to send.')).toBeTruthy()
    expect(screen.getByText('2 items not included')).toBeTruthy()
  })
})

describe('while the order may still change', () => {
  const expectBlocked = (reason: string) => {
    expect(link()).toBeNull()
    expect(button('Open WhatsApp').disabled).toBe(true)
    expect(screen.getByText(reason)).toBeTruthy()
  }

  it('waits while a green card is being changed, then uses the new quantity', async () => {
    const app = await opened()

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Change quantity' }))
    expectBlocked('Finish changing or removing the item first.')

    const amount = inCard('Sugar').getByRole('textbox', { name: 'Amount' })
    await app.user.clear(amount)
    await app.user.type(amount, '2')
    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Confirm quantity' }))

    expect(message()).toContain('1. Sugar\n   2 kg - ₹90')
    expect(message()).toContain('Total: ₹110')
  })

  it('waits while the owner is asked why a line is removed', async () => {
    const app = await opened()

    await app.user.click(inCard('Parle-G').getByRole('button', { name: 'Remove' }))
    expectBlocked('Finish changing or removing the item first.')

    await app.user.click(inCard('Parle-G').getByRole('button', { name: 'Added twice' }))

    await waitFor(() => expect(link()).not.toBeNull())
    expect(message()).not.toContain('Parle-G')
  })

  it('waits while this tab is reading more items', async () => {
    const slow = deferred<ParseResult>()
    const app = await start({ x: [ITEMS.sugar1kg], more: slow.reply })
    await app.type('x')
    await findCard('Sugar')
    await app.type('more')

    expect(sendButton().disabled).toBe(true)
    expect(screen.getByText('Wait: items are still being added.')).toBeTruthy()

    await act(async () => slow.resolve(ok([ITEMS.parle2])))
    await findCard('Parle-G')
    await app.user.click(sendButton())

    expect(message()).toContain('Total: ₹65')
  })

  it('waits while the mic is open for another tab', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    await app.type('x')
    await findCard('Sugar')
    await app.user.click(button('New parchi'))
    await app.user.click(button('Speak the order'))
    await screen.findByRole('button', { name: /tap to stop/ })
    await app.user.click(tab(1))

    expect(sendButton().disabled).toBe(true)
    expect(screen.getByText('Stop the mic first.')).toBeTruthy()
  })
})

describe('with several tabs', () => {
  it('sends only the active tab, and drops the number when the tab changes', async () => {
    const app = await start({ x: [ITEMS.sugar1kg], y: [ITEMS.parle2] })
    await app.type('x')
    await findCard('Sugar')
    await app.user.click(button('New parchi'))
    await app.type('y')
    await findCard('Parle-G')
    await app.user.click(sendButton())
    await app.user.type(phone(), '9876543210')

    expect(message()).toContain('1. Parle-G')
    expect(message()).not.toContain('Sugar')

    await app.user.click(tab(1))

    expect(preview()).toBeNull()
    await app.user.click(sendButton())
    expect(phone().value).toBe('')
    expect(message()).toContain('1. Sugar')
    expect(message()).not.toContain('Parle-G')
  })
})

describe('printing a parchi', () => {
  const sheet = () => document.querySelector<HTMLElement>('.print-sheet')
  const texts = (selector: string) =>
    [...sheet()!.querySelectorAll(selector)].map((node) => node.textContent)
  const stubPrint = () => vi.spyOn(window, 'print').mockImplementation(() => {})

  it('opens the print dialog only when the owner taps Print', async () => {
    const print = stubPrint()
    const app = await opened()
    expect(print).not.toHaveBeenCalled()

    await app.user.click(button('Print'))

    expect(print).toHaveBeenCalledOnce()
  })

  it('puts the sheet beside the app, so that print can hide everything else', async () => {
    await opened()

    expect(sheet()!.parentElement).toBe(document.body)
    expect(sheet()!.contains(screen.getByRole('main'))).toBe(false)
    expect(document.querySelectorAll('.print-sheet')).toHaveLength(1)
  })

  it('shows the same parchi as the message', async () => {
    await opened()

    expect(texts('h1')).toEqual([SHOP_NAME])
    expect(texts('.print-date')).toEqual([preview()!.split(/\n/)[1]])
    expect(texts('.print-name')).toEqual(['1. Sugar', '2. Parle-G'])
    expect(texts('.print-quantity')).toEqual(['1 kg', '2 × 1 packet'])
    expect(texts('.print-price')).toEqual(['₹45', '₹20'])
    expect(texts('.print-total')).toEqual(['Total: ₹65'])
    expect(texts('.print-footer')).toEqual(['List prepared by the shop'])
  })

  it('has the accepted lines only, with no owner warning or phone number', async () => {
    const app = await opened([ITEMS.sugar1kg, ITEMS.safola2l, ITEMS.vimBar])
    await app.user.type(phone(), '9876543210')

    expect(texts('.print-name')).toEqual(['1. Sugar'])
    expect(texts('.print-total')).toEqual(['Total: ₹45'])
    expect(sheet()!.textContent).not.toMatch(/safola|vim|not included|9876|98765|bill|gst/i)
  })

  it('does not need a valid phone number', async () => {
    const print = stubPrint()
    const app = await opened()
    await app.user.type(phone(), '98765')

    await app.user.click(button('Print'))

    expect(print).toHaveBeenCalledOnce()
  })

  it('is disabled while a line is being changed, then prints the new quantity', async () => {
    const print = stubPrint()
    const app = await opened()

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Change quantity' }))

    expect(button('Print').disabled).toBe(true)
    await app.user.click(button('Print'))
    expect(print).not.toHaveBeenCalled()

    const amount = inCard('Sugar').getByRole('textbox', { name: 'Amount' })
    await app.user.clear(amount)
    await app.user.type(amount, '2')
    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Confirm quantity' }))

    expect(button('Print').disabled).toBe(false)
    expect(texts('.print-quantity')[0]).toBe('2 kg')
    expect(texts('.print-total')).toEqual(['Total: ₹110'])
  })

  it('has a sheet only while the panel is open', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    await app.type('x')
    await findCard('Sugar')
    expect(sheet()).toBeNull()

    await app.user.click(sendButton())
    expect(sheet()).not.toBeNull()
    await app.user.click(button('Close'))
    expect(sheet()).toBeNull()

    await app.user.click(sendButton())
    await app.user.click(button('New parchi'))
    expect(sheet()).toBeNull()
  })
})
