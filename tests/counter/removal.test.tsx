// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ITEMS } from '../order/fixtures'
import { card, findCard, inCard, start, total } from './helpers'

afterEach(cleanup)

async function accepted() {
  const app = await start({ x: [ITEMS.sugar1kg] })
  await app.type('x')
  await findCard('Sugar')
  await app.user.click(inCard('Sugar').getByRole('button', { name: 'Remove' }))
  return app
}

const REASONS = [
  ['Wrong item', 'wrong_product', 1],
  ['Customer changed mind', 'changed_mind', 0],
  ['Added twice', 'duplicate', 0],
  ['Out of stock', 'out_of_stock', 0],
  ['Not sure / other', 'unclear', 0],
] as const

describe('removing a line of the order', () => {
  it('asks why and removes nothing yet', async () => {
    const app = await accepted()

    expect(inCard('Sugar').getByText('Why remove it?')).toBeTruthy()
    for (const [label] of REASONS) {
      expect(inCard('Sugar').getByRole('button', { name: label })).toBeTruthy()
    }
    expect(app.recordRemoval).not.toHaveBeenCalled()
    expect(total()).toBe('₹45')
  })

  it.each(REASONS)('%s records %s', async (label, reason, rejections) => {
    const app = await accepted()

    await app.user.click(inCard('Sugar').getByRole('button', { name: label }))

    await waitFor(() => expect(screen.queryByRole('listitem')).toBeNull())
    expect(total()).toBe('₹0')
    expect(app.recordRemoval).toHaveBeenCalledTimes(1)
    expect(app.recordRemoval).toHaveBeenCalledWith({
      reason,
      match: {
        productId: 'sugar',
        variantId: 'sugar--1kg',
        query: { phrase: 'chini' },
        spokenText: 'ek kilo chini',
        lang: 'hi',
        addedBy: 'auto_unique',
      },
    })
    await app.recordRemoval.mock.results[0]?.value
    expect(await app.db.rejections.count()).toBe(rejections)
  })

  it('keeps the line on Cancel', async () => {
    const app = await accepted()

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Keep item' }))

    expect(screen.queryByText('Why remove it?')).toBeNull()
    expect(card('Sugar').dataset.status).toBe('accepted')
    expect(app.recordRemoval).not.toHaveBeenCalled()
  })

  it('removes the line and says so when the reason cannot be saved', async () => {
    const app = await accepted()
    app.recordRemoval.mockRejectedValueOnce(new Error('disk full'))

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Wrong item' }))

    expect(await screen.findByText('The removal reason could not be remembered.')).toBeTruthy()
    expect(screen.queryByRole('listitem')).toBeNull()
  })
})

describe('choices after a rejection', () => {
  /** An accepted sugar line, and a yellow card for the same phrase in another tab. */
  async function twoTabs() {
    const app = await start({ one: [ITEMS.sugar1kg], two: [ITEMS.sugarNumberMissed] })
    await app.type('one')
    await findCard('Sugar')
    await app.user.click(screen.getByRole('button', { name: 'New parchi' }))
    await app.type('two')
    await findCard('chini')
    await app.user.type(inCard('chini').getByRole('textbox', { name: 'Amount' }), '2')
    await app.user.click(screen.getByRole('tab', { name: /^Parchi 1/ }))
    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Remove' }))
    return app
  }

  it('looks up other waiting cards again and clears what was typed', async () => {
    const app = await twoTabs()

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Wrong item' }))
    await app.user.click(screen.getByRole('tab', { name: /^Parchi 2/ }))

    // The only sugar is now rejected, so it is a marked, deliberate choice.
    const choice = await inCard('chini').findByRole('button', { name: /^Sugar, 1 kg/ })
    expect(choice.textContent).toContain('Marked wrong before')
    expect(inCard('chini').queryByRole('textbox')).toBeNull()
    expect(card('chini').dataset.status).toBe('pending')
    expect(app.recordSelection).not.toHaveBeenCalled()
  })

  it('leaves them alone for any other reason', async () => {
    const app = await twoTabs()
    app.findByAlias.mockClear()

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Added twice' }))
    await app.user.click(screen.getByRole('tab', { name: /^Parchi 2/ }))

    expect(inCard('chini').getByRole<HTMLInputElement>('textbox', { name: 'Amount' }).value).toBe(
      '2',
    )
    expect(app.findByAlias).not.toHaveBeenCalled()
  })

  it('disables a card that cannot be looked up again, until Retry works', async () => {
    const app = await twoTabs()
    app.findByAlias.mockRejectedValueOnce(new Error('db closed'))

    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Wrong item' }))
    await app.user.click(screen.getByRole('tab', { name: /^Parchi 2/ }))

    expect(await inCard('chini').findByText('Could not check this item again.')).toBeTruthy()
    expect(inCard('chini').queryByRole('textbox')).toBeNull()
    expect(inCard('chini').queryByRole('button', { name: /^Sugar/ })).toBeNull()

    await app.user.click(inCard('chini').getByRole('button', { name: 'Retry' }))

    expect(await inCard('chini').findByRole('button', { name: /^Sugar, 1 kg/ })).toBeTruthy()
  })

  it('looks up again a parse that was in flight during the rejection', async () => {
    let finish = () => {}
    const held = new Promise<void>((resolve) => {
      finish = resolve
    })
    const app = await start({ one: [ITEMS.sugar1kg], slow: [ITEMS.sugar1kg] })
    await app.type('one')
    await findCard('Sugar')
    await app.user.click(screen.getByRole('button', { name: 'New parchi' }))

    // Hold the next lookup's answer until after the rejection.
    let first = true
    app.findByAlias.mockImplementation(async (...args) => {
      const hold = first
      first = false
      const result = await app.realFindByAlias(...args)
      if (hold) await held
      return result
    })

    await app.type('slow')
    await app.user.click(screen.getByRole('tab', { name: /^Parchi 1/ }))
    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Remove' }))
    await app.user.click(inCard('Sugar').getByRole('button', { name: 'Wrong item' }))
    await waitFor(async () => expect(await app.db.rejections.count()).toBe(1))
    finish()
    await app.user.click(screen.getByRole('tab', { name: /^Parchi 2/ }))

    // The old answer said "unique". It must not become a green line.
    expect((await findCard('chini')).dataset.status).toBe('pending')
    expect(total()).toBe('₹0')
  })
})
