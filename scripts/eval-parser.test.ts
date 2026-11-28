/**
 * Opt-in live check: `npm run eval:parser`. It sends the sentences in
 * tests/utterances to the real model through the real function, and compares
 * the answers with what the tests expect. It uses your provider quota.
 *
 * The key must already be in the environment. Settings:
 *   EVAL_RUNS=2    repeat each sentence, to check that phrases stay the same
 *   EVAL_ONLY=atta only run cases whose name contains this
 */
import { describe, expect, it, vi } from 'vitest'
import { resolveProvider } from '../api/_llm'
import { EXAMPLES } from '../api/_prompt'
import { POST } from '../api/parse'
import { parseOrder } from '../src/parser/parser'
import { resolveItems } from '../src/parser/resolve'
import { setup } from '../tests/catalogue/helpers'
import { addOwnerProducts, loadUtterances, type UtteranceCase } from '../tests/parser/helpers'

/** The tokens-per-minute limit used to space out requests. */
const TOKENS_PER_MINUTE = 8_000
const RUNS = Math.max(1, Number(process.env.EVAL_RUNS) || 1)
const ONLY = process.env.EVAL_ONLY ?? ''
const configured = resolveProvider(process.env).ok
/** The model is shown these, so passing them proves little. */
const IN_PROMPT = new Set(EXAMPLES.map((example) => example.text))

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const tokenCounts: number[] = []
let lastTokens = 0

/** Reads token use from the provider's replies as they pass through. */
function countTokens(): void {
  const send = globalThis.fetch
  vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
    const response = await send(...args)
    if (response.ok) {
      const body = (await response.clone().json()) as { usage?: { total_tokens?: number } }
      lastTokens = body.usage?.total_tokens ?? 0
      tokenCounts.push(lastTokens)
    }
    return response
  })
}

const throughFunction: typeof fetch = (input, init) =>
  POST(new Request(new URL(String(input), 'http://localhost'), init))

async function parseLive({ text, lang }: UtteranceCase) {
  const call = () => parseOrder({ text, lang }, { fetch: throughFunction, timeoutMs: 20_000 })
  const first = await call()
  if (first.ok || first.error.code !== 'rate_limited') return first
  await pause(((first.error.retryAfterSeconds ?? 60) + 1) * 1000)
  return call()
}

/** What differs from the expected result. Confidence is not compared. */
async function differences(test: UtteranceCase) {
  const result = await parseLive(test)
  if (!result.ok) return { problems: [`error: ${result.error.code}`], phrases: '' }

  const { order } = result
  const { expected } = test
  const problems: string[] = []
  const compare = (label: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      problems.push(`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
    }
  }

  compare('intent', order.intent, expected.intent)
  compare('item count', order.items.length, expected.items.length)
  if (expected.customer) compare('phone', order.customer.phone, expected.customer.phone)
  if (expected.removalReasonHint !== undefined) {
    compare('removal reason', order.removalReasonHint, expected.removalReasonHint)
  }

  const { repository } = await setup()
  const listVariants = await addOwnerProducts(repository, test.ownerProducts)
  const resolved = await resolveItems(order, repository)
  expected.items.forEach((want, index) => {
    const got = order.items[index]
    compare(`item ${index} phrase`, got?.phrase, want.phrase)
    compare(`item ${index} measure`, got?.measure, want.measure)
    compare(`item ${index} count`, got?.count, want.count)
    if (want.pricePaise !== undefined) {
      compare(`item ${index} price`, got?.pricePaise, want.pricePaise)
    }
    const lookup = resolved.ok ? resolved.items[index]?.lookup : undefined
    if (want.status) {
      compare(`item ${index} status`, lookup?.status, want.status)
      compare(`item ${index} candidates`, lookup && listVariants(lookup), want.variantIds)
    }
  })

  return { problems, phrases: order.items.map((item) => item.phrase).join(' | ') }
}

describe.skipIf(!configured)('live parser evaluation', () => {
  it('reads the test sentences as expected', async () => {
    countTokens()
    // Cases that expect an error use a deliberately bad reply, so a live model
    // has nothing to match.
    const cases = loadUtterances().filter(
      (test) => !test.expected.error && test.name.includes(ONLY),
    )
    const failures: string[] = []
    const unstable: string[] = []

    for (const test of cases) {
      const seen = new Set<string>()
      for (let run = 0; run < RUNS; run += 1) {
        lastTokens = 0
        const { problems, phrases } = await differences(test)
        seen.add(phrases)
        for (const problem of problems) failures.push(`${test.name}: ${problem}`)
        const note = IN_PROMPT.has(test.text) ? ' [also a prompt example]' : ''
        console.log(`${problems.length ? 'FAIL' : 'ok  '} ${test.name} (${lastTokens} tokens)${note}`)
        await pause((lastTokens / TOKENS_PER_MINUTE) * 60_000)
      }
      if (seen.size > 1) unstable.push(`${test.name}: ${[...seen].join('  /  ')}`)
    }

    const total = tokenCounts.reduce((sum, value) => sum + value, 0)
    console.log(`\nAverage tokens per request: ${Math.round(total / (tokenCounts.length || 1))}`)
    console.log(`Phrases that changed between runs: ${unstable.length}`)
    for (const line of unstable) console.log(`  ${line}`)

    expect(failures).toEqual([])
  })
})
