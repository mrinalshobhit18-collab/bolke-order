/**
 * Opt-in live check: `npm run eval:parser`. It sends the sentences in
 * tests/utterances to the real model through the real function, and compares
 * the answers with what the tests expect. It uses your provider quota.
 *
 * The key must already be in the environment. Settings:
 *   EVAL_RUNS=2    repeat each sentence, to check that phrases stay the same
 *   EVAL_ONLY=atta,dozen only run cases whose name contains one of these
 */
import { describe, expect, it, vi } from 'vitest'
import { resolveProvider } from '../api/_llm'
import { EXAMPLES } from '../api/_prompt'
import { POST } from '../api/parse'
import { parseOrder } from '../src/parser/parser'
import { resolveItems } from '../src/parser/resolve'
import { safeguardDifferences, selectCases } from './eval-compare'
import { setup } from '../tests/catalogue/helpers'
import { addOwnerProducts, loadUtterances, type UtteranceCase } from '../tests/parser/helpers'

/** The tokens-per-minute limit used to space out requests. */
const TOKENS_PER_MINUTE = 8_000
const RUNS = Math.max(1, Number(process.env.EVAL_RUNS) || 1)
const ONLY = process.env.EVAL_ONLY ?? ''
const provider = resolveProvider(process.env)
const configured = provider.ok
const API_KEY = provider.ok ? provider.config.apiKey : ''
/** The model is shown these, so passing them proves little. */
const IN_PROMPT = new Set(EXAMPLES.map((example) => example.text))

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const tokenCounts: number[] = []
let lastTokens = 0
/** Wall-clock time of each successful provider request, until its body arrived. */
const latencies: number[] = []
let lastMs = 0

/** What the provider sent for the current run, one entry for each request. */
const rawReplies: string[] = []

/** Request headers are never recorded. This also covers a key echoed back. */
const record = (reply: string) => rawReplies.push(reply.replaceAll(API_KEY, '[key removed]'))

interface ProviderBody {
  usage?: { total_tokens?: number }
  choices?: Array<{ message?: { content?: unknown } }>
}

/** Reads token use and the model's text from replies as they pass through. */
function watchProvider(): void {
  const send = globalThis.fetch
  vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
    let response: Response
    const started = performance.now()
    try {
      response = await send(...args)
    } catch (error) {
      record(`(no reply: ${String(error)})`)
      throw error
    }
    const text = await response.clone().text()
    const elapsed = Math.round(performance.now() - started)
    if (!response.ok) {
      record(`(HTTP ${response.status}) ${text}`)
      return response
    }
    lastMs = elapsed
    latencies.push(elapsed)
    let content: unknown
    try {
      const body = JSON.parse(text) as ProviderBody
      lastTokens = body.usage?.total_tokens ?? 0
      tokenCounts.push(lastTokens)
      content = body.choices?.[0]?.message?.content
    } catch {
      content = undefined
    }
    // The model's own text, exactly as sent. Otherwise the whole reply.
    record(typeof content === 'string' ? content : `(no model text) ${text}`)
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

/** What differs from the expected result. Confidence scores are not compared. */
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
    const item = resolved.ok ? resolved.items[index] : undefined
    const lookup = item?.lookup
    for (const problem of safeguardDifferences(want, got, item?.confirmReasons)) {
      problems.push(`item ${index} ${problem}`)
    }
    if (want.status) {
      compare(`item ${index} status`, lookup?.status, want.status)
      compare(`item ${index} candidates`, lookup && listVariants(lookup), want.variantIds)
    }
  })

  return { problems, phrases: order.items.map((item) => item.phrase).join(' | ') }
}

describe.skipIf(!configured)('live parser evaluation', () => {
  it('reads the test sentences as expected', async () => {
    // First, so that a filter matching nothing fails before any request.
    const cases = selectCases(loadUtterances(), ONLY)
    watchProvider()
    const failures: string[] = []
    const unstable: string[] = []

    for (const test of cases) {
      const seen = new Set<string>()
      for (let run = 0; run < RUNS; run += 1) {
        lastTokens = 0
        lastMs = 0
        rawReplies.length = 0
        const { problems, phrases } = await differences(test)
        seen.add(phrases)
        for (const problem of problems) failures.push(`${test.name}: ${problem}`)
        // A label only: a known limitation still fails the run.
        const note =
          (IN_PROMPT.has(test.text) ? ' [also a prompt example]' : '') +
          (test.knownLimitation ? ' [known model limitation]' : '')
        console.log(`${problems.length ? 'FAIL' : 'ok  '} ${test.name} (${lastTokens} tokens, ${lastMs} ms)${note}`)
        if (problems.length) {
          console.log(`     text: ${test.text}`)
          for (const problem of problems) console.log(`     problem: ${problem}`)
          rawReplies.forEach((reply, index) => {
            console.log(`     raw reply ${index + 1} of ${rawReplies.length}:\n${reply}`)
          })
        }
        await pause((lastTokens / TOKENS_PER_MINUTE) * 60_000)
      }
      if (seen.size > 1) unstable.push(`${test.name}: ${[...seen].join('  /  ')}`)
    }

    const total = tokenCounts.reduce((sum, value) => sum + value, 0)
    console.log(`\nAverage tokens per request: ${Math.round(total / (tokenCounts.length || 1))}`)
    const totalMs = latencies.reduce((sum, value) => sum + value, 0)
    console.log(`Average latency per request: ${Math.round(totalMs / (latencies.length || 1))} ms`)
    console.log(`Phrases that changed between runs: ${unstable.length}`)
    for (const line of unstable) console.log(`  ${line}`)

    expect(failures).toEqual([])
  })
})
