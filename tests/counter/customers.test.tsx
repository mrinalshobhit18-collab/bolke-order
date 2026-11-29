// @vitest-environment jsdom
/** Saved customers on the Send panel. No link is followed. Numbers are made up. */
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CustomerRepository } from '../../src/customers/repository'
import { ITEMS } from '../order/fixtures'
import { findCard, inCard, start } from './helpers'

/** Links only: a form button must still submit. */
const stayOnPage = (event: Event) => {
  if (event.target instanceof Element && event.target.closest('a')) event.preventDefault()
}

beforeEach(() => document.addEventListener('click', stayOnPage))

afterEach(() => {
  cleanup()
  document.removeEventListener('click', stayOnPage)
  vi.restoreAllMocks()
})

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const noButton = (name: string | RegExp) => screen.queryByRole('button', { name })
const box = (name: string | RegExp) => screen.getByRole<HTMLInputElement>('textbox', { name })
const noBox = (name: string | RegExp) => screen.queryByRole('textbox', { name })
const phone = () => box(/Customer phone/)
const search = () => box('Find saved customer')
const findSearch = () => screen.findByRole('textbox', { name: 'Find saved customer' })
const link = () => screen.queryByRole<HTMLAnchorElement>('link', { name: 'Open WhatsApp' })
const message = () => decodeURIComponent(link()!.href.split('?text=')[1]!)
const sentTo = () => new URL(link()!.href).pathname.slice(1)
const confirmed = () => screen.queryByTestId('send-to')?.textContent ?? null
const results = () =>
  screen
    .queryAllByRole('button', { name: /••\d{4}/ })
    .map((item) => item.textContent ?? '')
const result = (digits: string) => button(new RegExp(`••${digits}`))
const sheetCustomer = () => document.querySelector('.print-sheet .print-customer')?.textContent
const tab = (number: number) => screen.getByRole('tab', { name: new RegExp(`^Parchi ${number}`) })

const SHARMA = { name: 'Sharma ji', phone: '9000000001' }
const VERMA = { name: 'Anita Verma', phone: '9000000003' }

async function saveTwoSharmas(customers: CustomerRepository) {
  await customers.save(SHARMA)
  await customers.save({
    name: 'Sharma ji',
    phone: '9000000002',
    pehchaan: 'Gandhi Nagar',
    others: [{ phone: '919000000001', pehchaan: 'Station Road' }],
  })
}

/** A parchi with two cards and the Send panel open. */
async function opened(prepare?: (customers: CustomerRepository) => Promise<unknown>) {
  const app = await start(
    { x: [ITEMS.sugar1kg, ITEMS.parle2] },
    prepare && ((_, customers) => prepare(customers)),
  )
  await app.type('x')
  await findCard('Sugar')
  await app.user.click(button('Send parchi'))
  return app
}

/** Types a number nobody has, and opens the save form once the list has loaded. */
async function offered(app: Awaited<ReturnType<typeof opened>>, number: string) {
  await app.user.type(phone(), number)
  await app.user.click(await screen.findByRole('button', { name: 'Save this customer?' }))
}

describe('saving a customer', () => {
  it('offers to save a new number, and saves nothing by itself', async () => {
    const app = await opened()
    await app.user.type(phone(), '9000000001')

    await screen.findByRole('button', { name: 'Save this customer?' })
    await app.user.click(link()!)
    await app.user.click(button('Save this customer?'))
    await app.user.type(box('Customer name'), 'Sharma ji')
    await app.user.click(link()!)

    expect(await app.customers.list()).toEqual([])
  })

  it('saves the name and number on the owner’s tap, then shows them', async () => {
    const app = await opened()
    await offered(app, '90000 00001')

    await app.user.type(box('Customer name'), 'Sharma ji')
    await app.user.click(button('Save customer'))

    await waitFor(() => expect(confirmed()).toBe('Sharma ji'))
    expect(await app.customers.list()).toMatchObject([
      { name: 'Sharma ji', phone: '919000000001', pehchaan: null },
    ])
    expect(noButton('Save this customer?')).toBeNull()
    expect(noBox('Customer name')).toBeNull()
  })

  it('never blocks sending while the form is open', async () => {
    const app = await opened()

    await offered(app, '9000000001')

    expect(sentTo()).toBe('919000000001')
  })

  it('asks for a name', async () => {
    const app = await opened()
    await offered(app, '9000000001')

    await app.user.click(button('Save customer'))

    expect(await screen.findByText('Enter the customer’s name.')).toBeTruthy()
    expect(await app.customers.list()).toEqual([])
  })

  it.each(['', '90000'])('makes no offer for the number %j', async (number) => {
    const app = await opened((customers) => customers.save(VERMA))
    await findSearch()
    if (number) await app.user.type(phone(), number)

    expect(noButton('Save this customer?')).toBeNull()
  })

  it('shows who has a saved number, and makes no offer', async () => {
    const app = await opened((customers) => customers.save(VERMA))

    await app.user.type(phone(), '+91 90000 00003')

    await waitFor(() => expect(confirmed()).toBe('Anita Verma'))
    expect(noButton('Save this customer?')).toBeNull()
  })

  it('drops a half-filled form when the number changes', async () => {
    const app = await opened()
    await offered(app, '9000000001')
    await app.user.type(box('Customer name'), 'Sharma ji')

    await app.user.clear(phone())
    await offered(app, '9000000002')

    expect(box('Customer name').value).toBe('')
  })

  it('shows the saved record if the number was saved meanwhile', async () => {
    const app = await opened()
    await offered(app, '9000000001')
    await app.customers.save({ name: 'Verma', phone: '9000000001' })

    await app.user.type(box('Customer name'), 'Sharma ji')
    await app.user.click(button('Save customer'))

    await waitFor(() => expect(confirmed()).toBe('Verma'))
    expect(await app.customers.list()).toMatchObject([{ name: 'Verma' }])
  })

  it('keeps the form and says so if the save fails', async () => {
    const app = await opened()
    await offered(app, '9000000001')
    vi.spyOn(app.db.customers, 'add').mockRejectedValue(new Error('full'))

    await app.user.type(box('Customer name'), 'Sharma ji')
    await app.user.click(button('Save customer'))

    expect(await screen.findByText('This customer could not be saved.')).toBeTruthy()
    expect(box('Customer name').value).toBe('Sharma ji')
    expect(sentTo()).toBe('919000000001')
  })
})

describe('saving a name that is already saved', () => {
  it('asks both for a pehchaan before saving either', async () => {
    const app = await opened((customers) => customers.save(SHARMA))
    await findSearch()
    await offered(app, '9000000002')

    await app.user.type(box('Customer name'), 'sharma')

    expect(
      screen.getByText('Sharma ji is already saved. How do you tell them apart?'),
    ).toBeTruthy()
    await app.user.click(button('Save customer'))
    expect(await screen.findByText('Each of them needs a pehchaan.')).toBeTruthy()
    expect(await app.customers.list()).toHaveLength(1)

    await app.user.type(box('Pehchaan for the new customer'), 'Gandhi Nagar')
    await app.user.type(box('Pehchaan for Sharma ji ••0001'), 'Station Road')
    await app.user.click(button('Save customer'))

    await waitFor(() => expect(confirmed()).toBe('sharma, Gandhi Nagar'))
    expect(await app.customers.list()).toMatchObject([
      { phone: '919000000002', pehchaan: 'Gandhi Nagar' },
      { phone: '919000000001', pehchaan: 'Station Road' },
    ])
  })

  it('refuses the same pehchaan for both', async () => {
    const app = await opened((customers) => customers.save(SHARMA))
    await findSearch()
    await offered(app, '9000000002')
    await app.user.type(box('Customer name'), 'Sharma ji')
    await app.user.type(box('Pehchaan for the new customer'), 'Station Road')
    await app.user.type(box('Pehchaan for Sharma ji ••0001'), 'station road')

    await app.user.click(button('Save customer'))

    expect(await screen.findByText('Give each one a different pehchaan.')).toBeTruthy()
    expect(await app.customers.list()).toHaveLength(1)
  })
})

describe('picking a regular', () => {
  it('has no search while nobody is saved', async () => {
    const app = await opened()
    await app.user.type(phone(), '9000000001')
    await screen.findByRole('button', { name: 'Save this customer?' })

    expect(noBox('Find saved customer')).toBeNull()
    expect(noButton('Recent')).toBeNull()
  })

  it('lists nobody until the owner searches', async () => {
    await opened((customers) => customers.save(VERMA))
    await findSearch()

    expect(results()).toEqual([])
    expect(link()!.href.startsWith('https://wa.me/?text=')).toBe(true)
  })

  it('does not pick by itself, even with one result', async () => {
    const app = await opened((customers) => customers.save(VERMA))

    await app.user.type(await findSearch(), 'anita')

    expect(results()).toHaveLength(1)
    expect(results()[0]).toMatch(/Anita Verma.*••0003.*Last used \d/)
    expect(phone().value).toBe('')
    expect(confirmed()).toBeNull()
    expect(link()).toBeNull()
    expect(button('Open WhatsApp').disabled).toBe(true)
    expect(screen.getByText('Pick a customer, or close the search.')).toBeTruthy()
  })

  it('fills in the saved number and shows who it is', async () => {
    const app = await opened((customers) => customers.save(VERMA))
    await app.user.type(await findSearch(), 'anita')

    await app.user.click(result('0003'))

    expect(phone().value).toBe('9000000003')
    expect(search().value).toBe('')
    expect(results()).toEqual([])
    expect(confirmed()).toBe('Anita Verma')
    expect(screen.getByText('Sending to +91 90000 00003').tagName).toBe('STRONG')
    expect(sentTo()).toBe('919000000003')
  })

  it('shows the recently used on request, at most five', async () => {
    const app = await opened(async (customers) => {
      for (let n = 1; n <= 6; n += 1) {
        await customers.save({ name: `Person ${n}`, phone: `900000000${n}` })
      }
    })
    await findSearch()

    await app.user.click(button('Recent'))

    expect(results()).toHaveLength(5)
    expect(results()[0]).toContain('Person 6')
    expect(link()).toBeNull()
    await app.user.click(button('Hide recent'))
    expect(results()).toEqual([])
    expect(link()).not.toBeNull()
  })

  it('says when nobody matches, and lets a typed number through instead', async () => {
    const app = await opened((customers) => customers.save(VERMA))
    await app.user.type(await findSearch(), 'zzz')

    expect(screen.getByText('No saved customer found.')).toBeTruthy()
    expect(link()).toBeNull()

    await app.user.type(phone(), '9000000009')

    expect(search().value).toBe('')
    expect(sentTo()).toBe('919000000009')
  })

  it('records the use only when the owner taps Open WhatsApp', async () => {
    const app = await opened((customers) => customers.save(VERMA))
    const markUsed = vi.spyOn(app.db.customers, 'update')
    await app.user.type(await findSearch(), 'anita')
    await app.user.click(result('0003'))
    expect(markUsed).not.toHaveBeenCalled()
    const [before] = await app.customers.list()

    await app.user.click(link()!)

    await waitFor(async () => {
      const [after] = await app.customers.list()
      expect(after!.lastUsed).toBeGreaterThan(before!.lastUsed)
    })
  })

  it('still sends if the use cannot be recorded', async () => {
    const app = await opened((customers) => customers.save(VERMA))
    vi.spyOn(app.db.customers, 'update').mockRejectedValue(new Error('full'))
    await app.user.type(await findSearch(), 'anita')
    await app.user.click(result('0003'))

    await app.user.click(link()!)

    expect(sentTo()).toBe('919000000003')
  })
})

describe('two saved customers with one name', () => {
  const QUESTION = /^Which Sharma ji\? (Gandhi Nagar or Station Road)\?$/

  it('asks which one, showing both, with nothing picked', async () => {
    const app = await opened(saveTwoSharmas)

    await app.user.type(await findSearch(), 'sharma')

    expect(screen.getByText(QUESTION)).toBeTruthy()
    expect(results()).toHaveLength(2)
    expect(results().join()).toMatch(/Gandhi Nagar.*••0002/)
    expect(results().join()).toMatch(/Station Road.*••0001/)
    expect(phone().value).toBe('')
    expect(link()).toBeNull()
  })

  it.each([
    ['0001', '919000000001', 'Station Road'],
    ['0002', '919000000002', 'Gandhi Nagar'],
  ])('sends to the one tapped (••%s)', async (digits, number, pehchaan) => {
    const app = await opened(saveTwoSharmas)
    await app.user.type(await findSearch(), 'sharma')

    await app.user.click(result(digits))

    expect(confirmed()).toBe(`Sharma ji, ${pehchaan}`)
    expect(sentTo()).toBe(number)
    expect(screen.queryByText(QUESTION)).toBeNull()
  })

  it('does not ask when the search already names one of them', async () => {
    const app = await opened(saveTwoSharmas)

    await app.user.type(await findSearch(), 'station')

    expect(results()).toHaveLength(1)
    expect(screen.queryByText(/^Which /)).toBeNull()
    expect(link()).toBeNull()
  })

  it('asks for a missing pehchaan before WhatsApp can open', async () => {
    const app = await opened()
    await app.db.customers.bulkAdd([
      { phone: '919000000001', name: 'Sharma ji', pehchaan: null, lastUsed: 1 },
      { phone: '919000000002', name: 'Sharma', pehchaan: 'Gandhi Nagar', lastUsed: 2 },
    ])
    // The list is read each time the panel opens.
    await app.user.click(button('Close'))
    await app.user.click(button('Send parchi'))
    await findSearch()

    await app.user.type(phone(), '9000000002')

    await waitFor(() => expect(confirmed()).toBe('Sharma, Gandhi Nagar'))
    expect(link()).toBeNull()
    expect(button('Open WhatsApp').disabled).toBe(true)

    await app.user.type(box('Pehchaan for Sharma ji ••0001'), 'Station Road')
    await app.user.click(button('Save pehchaan'))

    await waitFor(() => expect(link()).not.toBeNull())
    expect(sentTo()).toBe('919000000002')
    expect(noBox(/Pehchaan for/)).toBeNull()
  })
})

describe('the name on the parchi', () => {
  it('names the saved customer in the message and on paper, without the pehchaan', async () => {
    const app = await opened(saveTwoSharmas)
    await app.user.type(await findSearch(), 'sharma')
    await app.user.click(result('0001'))

    expect(message()).toMatch(/\nFor: Sharma ji\n\n1\. Sugar/)
    expect(screen.getByTestId('parchi-preview').textContent).toBe(message())
    expect(sheetCustomer()).toBe('For: Sharma ji')
    expect(message()).not.toContain('Station Road')
    expect(document.querySelector('.print-sheet')!.textContent).not.toMatch(/Station|9000/)
  })

  it('has no name line for a number nobody has', async () => {
    const app = await opened((customers) => customers.save(VERMA))
    await findSearch()

    await app.user.type(phone(), '9000000009')

    expect(message()).not.toContain('For:')
    expect(sheetCustomer()).toBeUndefined()
  })

  it('follows the number: editing one digit drops the name everywhere', async () => {
    const app = await opened((customers) => customers.save(VERMA))
    await app.user.type(await findSearch(), 'anita')
    await app.user.click(result('0003'))

    await app.user.type(phone(), '{Backspace}')

    expect(confirmed()).toBeNull()
    expect(link()).toBeNull()
    expect(screen.getByTestId('parchi-preview').textContent).not.toContain('For:')

    await app.user.type(phone(), '4')

    expect(confirmed()).toBeNull()
    expect(sentTo()).toBe('919000000004')
    expect(message()).not.toContain('Anita')
  })
})

describe('the pick and the order', () => {
  async function picked() {
    const app = await opened((customers) => customers.save(VERMA))
    await app.user.type(await findSearch(), 'anita')
    await app.user.click(result('0003'))
    return app
  }

  it('stays while the order changes, and the message follows', async () => {
    const app = await picked()

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Change quantity' }))
    expect(link()).toBeNull()
    const amount = inCard('Sugar').getByRole('textbox', { name: 'Amount' })
    await app.user.clear(amount)
    await app.user.type(amount, '2')
    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Confirm quantity' }))

    expect(confirmed()).toBe('Anita Verma')
    expect(sentTo()).toBe('919000000003')
    expect(message()).toContain('For: Anita Verma')
    expect(message()).toContain('Total: ₹110')
  })

  it('does not carry over to another tab', async () => {
    const app = await picked()
    await app.user.click(button('New parchi'))
    await app.type('x')
    await waitFor(() => expect(button('Send parchi').disabled).toBe(false))
    await app.user.click(button('Send parchi'))
    await findSearch()

    expect(phone().value).toBe('')
    expect(confirmed()).toBeNull()
    expect(message()).not.toContain('Anita')

    await app.user.click(tab(1))
    expect(screen.queryByTestId('send-to')).toBeNull()
  })
})

describe('privacy and failure', () => {
  it('logs no customer detail and gives the parser none', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(console, level),
    )
    const app = await opened(saveTwoSharmas)
    await app.user.type(await findSearch(), 'sharma')
    await app.user.click(result('0001'))
    await app.user.click(link()!)

    const written = JSON.stringify(logs.flatMap((log) => log.mock.calls))
    expect(written).not.toMatch(/Sharma|Station|9000000/)
    expect(JSON.stringify(app.parseOrder.mock.calls)).not.toMatch(/Sharma|Station|9000000/)
  })

  it('still sends to a typed number if the list cannot be read', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    vi.spyOn(app.db.customers, 'toArray').mockRejectedValue(new Error('broken'))
    await app.type('x')
    await findCard('Sugar')
    await app.user.click(button('Send parchi'))

    expect(await screen.findByText('Saved customers could not be read.')).toBeTruthy()
    await app.user.type(phone(), '9000000001')

    expect(sentTo()).toBe('919000000001')
    expect(noBox('Find saved customer')).toBeNull()
    expect(noButton('Save this customer?')).toBeNull()
    expect(within(screen.getByRole('main')).queryByTestId('send-to')).toBeNull()
  })
})
