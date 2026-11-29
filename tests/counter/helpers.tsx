/**
 * Renders the app with a fake `parseOrder` that returns fixed output. The
 * catalogue is real, on an in-memory IndexedDB. Nothing calls the network.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { vi } from 'vitest'
import App from '../../src/App'
import { createCustomerRepository } from '../../src/customers/repository'
import type { CustomerRepository } from '../../src/customers/repository'
import type { ParsedItem, ParseRequest, ParseResult } from '../../src/parser/contract'
import { setup } from '../catalogue/helpers'
import { order } from '../order/fixtures'
import { fakeSpeech } from './fake-speech'

export type Reply = ParsedItem[] | ParseResult | (() => Promise<ParseResult>)

export const ok = (items: ParsedItem[]): ParseResult => ({ ok: true, order: order(items) })

/** `replies` is keyed by the typed text. A list gives one reply for each call. */
export async function start(
  replies: Record<string, Reply | { each: Reply[] }>,
  prepare?: (
    repository: Awaited<ReturnType<typeof setup>>['repository'],
    customers: CustomerRepository,
  ) => Promise<unknown>,
) {
  const { db, repository } = await setup()
  let time = Date.UTC(2026, 10, 28)
  const customers = createCustomerRepository(db, { now: () => ++time })
  await prepare?.(repository, customers)
  const used = new Map<string, number>()
  const parseOrder = vi.fn(async ({ text }: ParseRequest): Promise<ParseResult> => {
    let reply = replies[text]
    if (reply && !Array.isArray(reply) && typeof reply === 'object' && 'each' in reply) {
      const index = used.get(text) ?? 0
      used.set(text, index + 1)
      reply = reply.each[index]
    }
    if (reply === undefined || 'each' in Object(reply)) throw new Error(`no reply for ${text}`)
    if (typeof reply === 'function') return reply()
    return Array.isArray(reply) ? ok(reply) : (reply as ParseResult)
  })

  const recordSelection = vi.spyOn(repository, 'recordSelection')
  const recordRemoval = vi.spyOn(repository, 'recordRemoval')
  const realFindByAlias = repository.findByAlias
  const findByAlias = vi.spyOn(repository, 'findByAlias')
  const voice = fakeSpeech()
  const user = userEvent.setup()
  // StrictMode, as in main.tsx: it must not cause a second write.
  render(
    <StrictMode>
      <App services={{ parseOrder, repository, customers, speech: voice.speech }} />
    </StrictMode>,
  )

  const type = async (text: string) => {
    const box = screen.getByRole('textbox', { name: 'Type the order' })
    await user.clear(box)
    await user.type(box, text)
    await user.click(screen.getByRole('button', { name: 'Add items' }))
  }

  return {
    db,
    repository,
    customers,
    parseOrder,
    recordSelection,
    recordRemoval,
    findByAlias,
    realFindByAlias,
    voice,
    user,
    type,
  }
}

export const card = (name: string) => screen.getByRole('listitem', { name })

export const findCard = (name: string) => screen.findByRole('listitem', { name })

export const inCard = (name: string) => within(card(name))

export const total = () => screen.getByTestId('total').textContent
