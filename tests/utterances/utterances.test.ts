/**
 * Typed sentences through the real parser and the real M1 lookup. Only `fetch`
 * is faked, with a hand-written model response, so this does NOT test how well
 * the model reads a sentence. `npm run eval:parser` does that.
 */
import { describe, expect, it } from 'vitest'
import { parseOrder } from '../../src/parser/parser'
import { resolveItems } from '../../src/parser/resolve'
import { setup } from '../catalogue/helpers'
import { addOwnerProducts, fakeFetch, jsonResponse, loadUtterances } from '../parser/helpers'

const cases = loadUtterances()

describe('typed utterances', () => {
  it('has cases to run', () => {
    expect(cases.length).toBeGreaterThanOrEqual(30)
  })

  it.each(cases)('$name: $text', async (testCase) => {
    const { text, lang, ownerProducts, modelResponse, expected } = testCase
    const server = fakeFetch(jsonResponse(modelResponse))

    const result = await parseOrder({ text, lang }, { fetch: server.fetch })

    if (expected.error) {
      expect(result).toEqual({ ok: false, transcript: text, error: { code: expected.error } })
      expect(server.calls).toHaveLength(2)
      return
    }
    expect(result).toMatchObject({ ok: true })
    if (!result.ok) return
    const { order } = result
    expect(server.calls).toHaveLength(1)
    expect(order).toMatchObject({ intent: expected.intent, transcript: text, lang })
    if (expected.customer) expect(order.customer).toEqual(expected.customer)
    if (expected.answer) expect(order.answer).toEqual(expected.answer)
    if (expected.removalReasonHint !== undefined) {
      expect(order.removalReasonHint).toBe(expected.removalReasonHint)
    }

    expect(order.items).toHaveLength(expected.items.length)
    expected.items.forEach(({ phrase, measure, count, countUnit, pricePaise }, index) => {
      expect(order.items[index]).toMatchObject({ phrase, measure, count, countUnit })
      if (pricePaise !== undefined) expect(order.items[index]?.pricePaise).toBe(pricePaise)
    })

    const { repository } = await setup()
    const listVariants = await addOwnerProducts(repository, ownerProducts)
    const resolved = await resolveItems(order, repository)

    expect(resolved).toMatchObject({ ok: true })
    if (!resolved.ok) return
    if (expected.unresolved) {
      expect(resolved.items).toEqual([])
      return
    }
    expect(resolved.items).toHaveLength(expected.items.length)
    resolved.items.forEach(({ lookup, confirmReasons }, index) => {
      const want = expected.items[index]
      expect(lookup.status).toBe(want?.status)
      expect(listVariants(lookup)).toEqual(want?.variantIds)
      expect(confirmReasons).toEqual(want?.confirmReasons)
      if (want?.reason) expect(lookup).toMatchObject({ reason: want.reason })
    })
  })
})
