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

  const limited = cases.filter((testCase) => testCase.knownLimitation)

  it('records the known model limitations without lowering what is expected', () => {
    expect(limited.map((testCase) => testCase.name)).toEqual([
      'count-and-pack-size',
      'generalise-repeated-number',
      'no-match',
      'trailing-particle-trimmed',
      'vague-description-not-guessed',
    ])
    for (const { expected, knownLimitation } of limited) {
      // A correct reply still has the number that the observed one left out.
      expect(expected.items[0]?.count).toEqual(expect.any(Number))
      expect(knownLimitation?.observedReply.items[0]?.count).toBeNull()
    }
  })

  it.each(limited)(
    '$name: asks about the reply the real model sent',
    async ({ text, lang, knownLimitation }) => {
      const server = fakeFetch(jsonResponse(knownLimitation?.observedReply))
      const result = await parseOrder({ text, lang }, { fetch: server.fetch })
      if (!result.ok) throw new Error(result.error.code)
      const { repository } = await setup()

      const resolved = await resolveItems(result.order, repository)

      if (!resolved.ok) throw new Error(resolved.error.code)
      expect(resolved.items[0]?.confirmReasons).toEqual(knownLimitation?.confirmReasons)
      // The missing number is never guessed.
      expect(resolved.items[0]?.item.count).toBeNull()
    },
  )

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
