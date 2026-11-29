// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Intent } from '../../src/parser/contract'
import type { ParseResult } from '../../src/parser/contract'
import { ITEMS, order } from '../order/fixtures'
import { card, findCard, inCard, ok, start, total } from './helpers'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const box = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Type the order' })
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const tab = (number: number) => screen.getByRole('tab', { name: new RegExp(`^Parchi ${number}`) })

function deferred() {
  let resolve: (result: ParseResult) => void = () => {}
  const promise = new Promise<ParseResult>((done) => {
    resolve = done
  })
  return { reply: () => promise, resolve }
}

describe('errors and ignored commands', () => {
  it('keeps the text on an error and retries it', async () => {
    const failed: ParseResult = { ok: false, transcript: 'x', error: { code: 'offline' } }
    const app = await start({ x: { each: [failed, ok([ITEMS.sugar1kg])] } })

    await app.type('x')

    expect(await screen.findByText('No internet.')).toBeTruthy()
    expect(box().value).toBe('x')
    await app.user.click(button('Retry'))

    await findCard('Sugar')
    expect(screen.queryByText('No internet.')).toBeNull()
    expect(app.parseOrder).toHaveBeenCalledTimes(2)
  })

  it('says how long to wait when rate limited', async () => {
    const app = await start({
      x: {
        ok: false,
        transcript: 'x',
        error: { code: 'rate_limited', retryAfterSeconds: 12 },
      },
    })

    await app.type('x')

    expect(await screen.findByText('Too many requests. Wait 12 seconds.')).toBeTruthy()
  })

  it('keeps the text when the catalogue cannot be read', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    app.findByAlias.mockRejectedValueOnce(new Error('db closed'))

    await app.type('x')

    expect(await screen.findByText('Could not read the item list.')).toBeTruthy()
    expect(box().value).toBe('x')
    await app.user.click(button('Retry'))
    await findCard('Sugar')
  })

  it.each<[Intent, string]>([
    ['remove_item', 'Changes by voice or text are not supported yet. Use the buttons on the cards.'],
    ['change_quantity', 'Changes by voice or text are not supported yet. Use the buttons on the cards.'],
    ['show_total', 'This command is not supported yet.'],
    ['new_product', 'This command is not supported yet.'],
    ['unknown', 'No item found in that text.'],
  ])('makes no card for %s', async (intent, message) => {
    const items = intent === 'show_total' || intent === 'unknown' ? [] : [ITEMS.sugar1kg]
    const app = await start({ x: { ok: true, order: order(items, intent) } })

    await app.type('x')

    expect(await screen.findByText(message)).toBeTruthy()
    expect(screen.queryByRole('listitem')).toBeNull()
    expect(app.findByAlias).not.toHaveBeenCalled()
    expect(box().value).toBe('x')
  })

  it('does nothing for empty text', async () => {
    const app = await start({})

    expect(button('Add items').disabled).toBe(true)
    await app.user.type(box(), '   ')

    expect(button('Add items').disabled).toBe(true)
    expect(app.parseOrder).not.toHaveBeenCalled()
  })

  it('logs timings but no text', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {})
    const app = await start({ 'ek kilo chini': [ITEMS.sugar1kg] })

    await app.type('ek kilo chini')
    await findCard('Sugar')

    const lines = log.mock.calls.map((call) => call.join(' '))
    expect(lines).toContainEqual(expect.stringMatching(/^parse \d+ms, resolve \d+ms$/))
    expect(lines.join()).not.toContain('chini')
  })
})

describe('parchi tabs', () => {
  it('stops at four', async () => {
    const app = await start({})

    for (let count = 0; count < 3; count += 1) await app.user.click(button('New parchi'))

    expect(screen.getAllByRole('tab')).toHaveLength(4)
    expect(button('New parchi').disabled).toBe(true)
  })

  it('keeps pending questions and typed quantities apart', async () => {
    const app = await start({ one: [ITEMS.sugarNumberMissed], two: [ITEMS.safola2l] })
    await app.type('one')
    await findCard('chini')
    await app.user.type(inCard('chini').getByRole('textbox', { name: 'Amount' }), '3')
    await app.user.type(box(), 'half typed')

    await app.user.click(button('New parchi'))

    expect(screen.queryByRole('listitem')).toBeNull()
    expect(box().value).toBe('')
    await app.type('two')
    await findCard('Safola')
    expect(screen.queryByRole('listitem', { name: 'chini' })).toBeNull()
    expect(tab(1).textContent).toContain('1 waiting')
    expect(tab(2).textContent).toContain('1 waiting')

    await app.user.click(tab(1))

    expect(screen.queryByRole('listitem', { name: 'Safola' })).toBeNull()
    expect(inCard('chini').getByRole<HTMLInputElement>('textbox', { name: 'Amount' }).value).toBe(
      '3',
    )
    expect(box().value).toBe('half typed')
  })

  it('puts a late result in the tab that asked for it', async () => {
    const slow = deferred()
    const app = await start({ slow: slow.reply, fast: [ITEMS.parle2] })
    await app.type('slow')
    expect(button('Reading…').disabled).toBe(true)

    await app.user.click(button('New parchi'))
    await app.type('fast')
    await findCard('Parle-G')
    slow.resolve(ok([ITEMS.sugar1kg]))

    await waitFor(() => expect(tab(1).textContent).not.toContain('Reading'))
    expect(screen.queryByRole('listitem', { name: 'Sugar' })).toBeNull()
    expect(total()).toBe('₹20')
    await app.user.click(tab(1))
    expect((await findCard('Sugar')).dataset.status).toBe('accepted')
    expect(total()).toBe('₹45')
  })

  it('drops the result for a closed tab', async () => {
    const slow = deferred()
    const app = await start({ slow: slow.reply })
    await app.type('slow')

    await app.user.click(button('Close Parchi 1'))
    slow.resolve(ok([ITEMS.sugar1kg]))
    await waitFor(() => expect(app.findByAlias).toHaveBeenCalled())

    expect(screen.queryByRole('listitem')).toBeNull()
    expect(total()).toBe('₹0')
  })

  it('confirms before closing a tab with items, and writes nothing', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    await app.type('x')
    await findCard('Sugar')

    await app.user.click(button('Close Parchi 1'))
    expect(screen.getByText('Close Parchi 1? Its items will be lost.')).toBeTruthy()
    await app.user.click(button('Keep it'))
    expect(card('Sugar')).toBeTruthy()

    await app.user.click(button('Close Parchi 1'))
    await app.user.click(button('Close it'))

    expect(screen.queryByRole('listitem')).toBeNull()
    expect(screen.getAllByRole('tab')).toHaveLength(1)
    expect(app.recordRemoval).not.toHaveBeenCalled()
  })
})
