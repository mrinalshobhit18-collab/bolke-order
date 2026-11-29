// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { GOLD_2L, TOTAL_2L, ref } from '../catalogue/helpers'
import { ITEMS } from '../order/fixtures'
import { card, findCard, inCard, start, total } from './helpers'

afterEach(cleanup)

const THREE = 'ek kilo chini, do Parle-G, Safola do litre wala'
const threeItems = [ITEMS.sugar1kg, ITEMS.parle2, ITEMS.safola2l]

const GOLD_BUTTON = /^Safola Gold, 2 l, ₹370/
const TOTAL_BUTTON = /^Safola Total, 2 l, ₹410/

describe('typed order to cards', () => {
  it('sends the typed text in the shop language', async () => {
    const app = await start({ [THREE]: threeItems })

    await app.type(THREE)

    expect(app.parseOrder).toHaveBeenCalledWith({ text: THREE, lang: 'hi' })
  })

  it('shows green and yellow cards and totals only the green ones', async () => {
    const app = await start({ [THREE]: threeItems })

    await app.type(THREE)

    expect((await findCard('Sugar')).dataset.status).toBe('accepted')
    expect(card('Parle-G').dataset.status).toBe('accepted')
    expect(card('Safola').dataset.status).toBe('pending')
    expect(inCard('Safola').getByText('Needs you')).toBeTruthy()
    expect(total()).toBe('₹65')
    expect(screen.getByText('1 not included')).toBeTruthy()
    expect(app.recordSelection).not.toHaveBeenCalled()
    // The text is cleared once it has become cards.
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Type the order' }).value).toBe('')
  })

  it('records one selection when the owner picks, then counts the line', async () => {
    const app = await start({ [THREE]: threeItems })
    await app.type(THREE)
    await findCard('Safola')

    await app.user.click(inCard('Safola').getByRole('button', { name: GOLD_BUTTON }))

    expect((await findCard('Safola Gold')).dataset.status).toBe('accepted')
    expect(total()).toBe('₹435')
    expect(screen.queryByText(/not included/)).toBeNull()
    expect(app.recordSelection).toHaveBeenCalledTimes(1)
    expect(app.recordSelection).toHaveBeenCalledWith({
      query: { phrase: 'Safola', size: { value: 2, unit: 'l' } },
      lang: 'hi',
      chosen: GOLD_2L,
      offered: [GOLD_2L, TOTAL_2L],
    })
  })

  it('writes once for a double tap', async () => {
    const app = await start({ safola: [ITEMS.safola2l] })
    await app.type('safola')
    await findCard('Safola')

    await app.user.dblClick(inCard('Safola').getByRole('button', { name: TOTAL_BUTTON }))

    await findCard('Safola Total')
    expect(app.recordSelection).toHaveBeenCalledTimes(1)
  })

  it('keeps the line and says so when the choice cannot be saved', async () => {
    const app = await start({ safola: [ITEMS.safola2l] })
    app.recordSelection.mockRejectedValueOnce(new Error('disk full'))
    await app.type('safola')
    await findCard('Safola')

    await app.user.click(inCard('Safola').getByRole('button', { name: GOLD_BUTTON }))

    expect(await screen.findByText('This choice could not be remembered.')).toBeTruthy()
    expect(card('Safola Gold').dataset.status).toBe('accepted')
  })

  it('highlights a remembered choice but still asks', async () => {
    const app = await start({ safola: [ITEMS.safola2l] }, (repository) =>
      repository.recordSelection({
        query: { phrase: 'Safola', size: { value: 2, unit: 'l' } },
        lang: 'hi',
        chosen: TOTAL_2L,
        offered: [GOLD_2L, TOTAL_2L],
      }),
    )
    app.recordSelection.mockClear()

    await app.type('safola')

    expect((await findCard('Safola')).dataset.status).toBe('pending')
    const suggested = inCard('Safola').getByRole('button', { name: TOTAL_BUTTON })
    expect(suggested.textContent).toContain('Chosen last time')

    await app.user.click(inCard('Safola').getByRole('button', { name: GOLD_BUTTON }))

    await findCard('Safola Gold')
    expect(app.recordSelection).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a parser-only match', ITEMS.mithai, 'mithai'],
    ['an unsure reading', ITEMS.sugarUnsure, 'chini'],
  ])('confirms %s and records it', async (_name, item, phrase) => {
    const app = await start({ x: [item] })
    await app.type('x')
    await findCard(phrase)
    expect(inCard(phrase).getByText('Is it Sugar?')).toBeTruthy()

    await app.user.click(inCard(phrase).getByRole('button', { name: /^Sugar, 1 kg/ }))

    await findCard('Sugar')
    expect(app.recordSelection).toHaveBeenCalledWith(
      expect.objectContaining({
        chosen: ref('sugar', '1kg'),
        offered: [ref('sugar', '1kg')],
      }),
    )
  })

  it('shows a red card that Remove deletes without any write', async () => {
    const app = await start({ vim: [ITEMS.vimBar] })
    await app.type('vim')
    expect((await findCard('Vim bar')).dataset.status).toBe('unmatched')
    expect(inCard('Vim bar').getByText('Not in the list')).toBeTruthy()

    await app.user.click(inCard('Vim bar').getByRole('button', { name: 'Remove' }))

    expect(screen.queryByRole('listitem')).toBeNull()
    expect(app.recordRemoval).not.toHaveBeenCalled()
    expect(app.recordSelection).not.toHaveBeenCalled()
  })

  it('removes a yellow card with no reason panel and no write', async () => {
    const app = await start({ safola: [ITEMS.safola2l] })
    await app.type('safola')
    await findCard('Safola')

    await app.user.click(inCard('Safola').getByRole('button', { name: 'Remove' }))

    expect(screen.queryByRole('listitem')).toBeNull()
    expect(screen.queryByText('Why remove it?')).toBeNull()
    expect(app.recordRemoval).not.toHaveBeenCalled()
  })
})

describe('quantity questions', () => {
  const amountBox = (name: string) =>
    inCard(name).getByRole<HTMLInputElement>('textbox', { name: 'Amount' })
  const confirm = (name: string) =>
    inCard(name).getByRole<HTMLButtonElement>('button', { name: 'Confirm quantity' })

  it('never uses the default for a flagged item', async () => {
    const app = await start({ x: [ITEMS.sugarNumberMissed] })
    await app.type('x')
    await findCard('chini')

    expect(inCard('chini').getByText('Heard: do chini')).toBeTruthy()
    expect(amountBox('chini').value).toBe('')
    expect(confirm('chini').disabled).toBe(true)
    expect(total()).toBe('₹0')

    await app.user.type(amountBox('chini'), '2')
    await app.user.click(confirm('chini'))

    await findCard('Sugar')
    expect(total()).toBe('₹90')
    // No product question was asked, so nothing is learned.
    expect(app.recordSelection).not.toHaveBeenCalled()
  })

  it('asks for a quantity after a choice, and records only on acceptance', async () => {
    const app = await start({ atta: [ITEMS.atta1kg] })
    await app.type('atta')
    await findCard('atta')

    await app.user.click(inCard('atta').getByRole('button', { name: /^Aashirvaad Atta/ }))

    const packs = inCard('atta').getByRole<HTMLInputElement>('textbox', { name: 'Number of packs' })
    expect(packs.value).toBe('')
    expect(app.recordSelection).not.toHaveBeenCalled()
    expect(total()).toBe('₹0')

    await app.user.type(packs, '2')
    await app.user.click(confirm('atta'))

    await findCard('Aashirvaad Atta')
    expect(total()).toBe('₹530')
    expect(app.recordSelection).toHaveBeenCalledTimes(1)
    expect(app.recordSelection.mock.calls[0]?.[0].chosen).toEqual(ref('aashirvaad-atta', '5kg'))
  })

  it('teaches nothing from a choice that was changed before accepting', async () => {
    const app = await start({ atta: [ITEMS.atta1kg] })
    await app.type('atta')
    await findCard('atta')

    await app.user.click(inCard('atta').getByRole('button', { name: /^Aashirvaad Atta/ }))
    await app.user.click(inCard('atta').getByRole('button', { name: /^Wheat Atta/ }))

    await findCard('Wheat Atta')
    expect(app.recordSelection).toHaveBeenCalledTimes(1)
    expect(app.recordSelection.mock.calls[0]?.[0].chosen).toEqual(ref('atta-loose', '1kg'))
  })

  it('accepts an unusual quantity on a yes', async () => {
    const app = await start({ x: [ITEMS.sugar50kg] })
    await app.type('x')
    await findCard('chini')
    expect(inCard('chini').getByText('Really 50 kg?')).toBeTruthy()
    expect(total()).toBe('₹0')

    await app.user.click(inCard('chini').getByRole('button', { name: 'Yes, 50 kg' }))

    await findCard('Sugar')
    expect(total()).toBe('₹2,250')
    expect(inCard('Sugar').getByText('Large quantity')).toBeTruthy()
  })

  it('lets the owner change an unusual quantity, without asking again', async () => {
    const app = await start({ x: [ITEMS.sugar50kg] })
    await app.type('x')
    await findCard('chini')

    await app.user.click(inCard('chini').getByRole('button', { name: 'Change' }))
    expect(amountBox('chini').value).toBe('')
    await app.user.type(amountBox('chini'), '60')
    await app.user.click(confirm('chini'))

    await findCard('Sugar')
    expect(total()).toBe('₹2,700')
    expect(screen.queryByText(/Really/)).toBeNull()
    expect(inCard('Sugar').getByText('Large quantity')).toBeTruthy()
  })

  it('changes an accepted quantity without writing anything', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    await app.type('x')
    await findCard('Sugar')
    expect(inCard('Sugar').queryByText('Large quantity')).toBeNull()

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Change quantity' }))
    expect(amountBox('Sugar').value).toBe('1')
    await app.user.clear(amountBox('Sugar'))
    expect(confirm('Sugar').disabled).toBe(true)
    await app.user.type(amountBox('Sugar'), '250')
    await app.user.selectOptions(inCard('Sugar').getByRole('combobox', { name: 'Unit' }), 'g')
    await app.user.click(confirm('Sugar'))

    await waitFor(() => expect(total()).toBe('₹11.25'))
    expect(app.recordSelection).not.toHaveBeenCalled()
    expect(app.recordRemoval).not.toHaveBeenCalled()
  })
})
