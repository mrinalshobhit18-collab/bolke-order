// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ParseResult } from '../../src/parser/contract'
import { ITEMS } from '../order/fixtures'
import { card, findCard, inCard, ok, start, total } from './helpers'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const TEXT = 'ek kilo chini, do packet Parle-G'
const REQUEST = { text: TEXT, lang: 'hi' }
const WAIT = 'Too many requests. Wait 12 seconds.'

/** What `parseOrder` returns for an HTTP 429. */
const RATE_LIMITED: ParseResult = {
  ok: false,
  transcript: TEXT,
  error: { code: 'rate_limited', retryAfterSeconds: 12 },
}

const ORDER = ok([ITEMS.sugar1kg, { ...ITEMS.parle2, countUnit: 'packet' }])

const box = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Type the order' })
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const buttonIfShown = (name: string) => screen.queryByRole('button', { name })
const cards = () => screen.queryAllByRole('listitem')

/** A promise that stays open until `release` is called. */
function gate() {
  let release: () => void = () => {}
  const opened = new Promise<void>((done) => {
    release = done
  })
  return { opened, release }
}

/** A `parseOrder` reply that waits for the gate. */
function held(result: ParseResult) {
  const { opened, release } = gate()
  return { reply: () => opened.then(() => result), release }
}

function expectOrderOnce() {
  expect(cards()).toHaveLength(2)
  expect(screen.getAllByRole('listitem', { name: 'Sugar' })).toHaveLength(1)
  expect(screen.getAllByRole('listitem', { name: 'Parle-G' })).toHaveLength(1)
  expect(total()).toBe('₹65')
}

describe('retrying after a rate limit', () => {
  it('keeps the text and adds nothing on the failed attempt', async () => {
    const app = await start({ [TEXT]: RATE_LIMITED })

    await app.type(TEXT)

    expect(await screen.findByText(WAIT)).toBeTruthy()
    expect(box().value).toBe(TEXT)
    expect(button('Retry').disabled).toBe(false)
    expect(cards()).toHaveLength(0)
    expect(total()).toBe('₹0')
    expect(app.parseOrder).toHaveBeenCalledTimes(1)
    expect(app.findByAlias).not.toHaveBeenCalled()
    expect(app.recordSelection).not.toHaveBeenCalled()
    expect(app.recordRemoval).not.toHaveBeenCalled()
  })

  it('sends the same request again and clears the text only after the cards are made', async () => {
    const second = held(ORDER)
    const app = await start({ [TEXT]: { each: [RATE_LIMITED, second.reply] } })
    const matching = gate()
    app.findByAlias.mockImplementation(async (...args) => {
      await matching.opened
      return app.realFindByAlias(...args)
    })
    await app.type(TEXT)
    await screen.findByText(WAIT)

    await app.user.click(button('Retry'))

    // The parser has not replied yet.
    expect(button('Reading…').disabled).toBe(true)
    expect(box().value).toBe(TEXT)
    expect(cards()).toHaveLength(0)
    expect(screen.queryByText(WAIT)).toBeNull()
    expect(buttonIfShown('Retry')).toBeNull()
    expect(app.parseOrder).toHaveBeenNthCalledWith(1, REQUEST)
    expect(app.parseOrder).toHaveBeenNthCalledWith(2, REQUEST)

    // The parser has replied, but matching has not finished.
    second.release()
    await waitFor(() => expect(app.findByAlias).toHaveBeenCalled())
    expect(button('Reading…').disabled).toBe(true)
    expect(box().value).toBe(TEXT)
    expect(cards()).toHaveLength(0)

    matching.release()
    await findCard('Sugar')

    expectOrderOnce()
    expect(card('Sugar').dataset.status).toBe('accepted')
    expect(card('Parle-G').dataset.status).toBe('accepted')
    expect(inCard('Sugar').getByText('1 kg')).toBeTruthy()
    expect(inCard('Parle-G').getByText('2 × 1 packet')).toBeTruthy()
    expect(box().value).toBe('')
    expect(buttonIfShown('Retry')).toBeNull()
    expect(app.parseOrder).toHaveBeenCalledTimes(2)
    expect(app.recordSelection).not.toHaveBeenCalled()
  })

  it('makes one request and one set of cards however often Retry is tried', async () => {
    const second = held(ORDER)
    // A third reply, so that an extra request would add cards, as a real one would.
    const app = await start({ [TEXT]: { each: [RATE_LIMITED, second.reply, ORDER] } })
    await app.type(TEXT)
    await screen.findByText(WAIT)
    const form = box().closest('form')!

    await app.user.dblClick(button('Retry'))
    await app.user.type(box(), '{Enter}')
    // This gets past the disabled button, to the check inside `submit`.
    fireEvent.submit(form)

    expect(app.parseOrder).toHaveBeenCalledTimes(2)
    second.release()
    await findCard('Sugar')
    await waitFor(() => expect(button('Add items')).toBeTruthy())

    expectOrderOnce()
    expect(box().value).toBe('')
    expect(app.parseOrder).toHaveBeenCalledTimes(2)
  })
})
