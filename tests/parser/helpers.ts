import { readdirSync, readFileSync } from 'node:fs'
import type { CatalogueRepository, NewProductInput } from '../../src/catalogue/repository'
import type { LookupResult } from '../../src/catalogue/types'
import type { LangCode } from '../../src/shared/languages'
import type { ParsedItem, WireItem, WireResponse } from '../../src/parser/contract'
import { variantIds } from '../catalogue/helpers'

export interface ExpectedItem {
  phrase: string
  measure: ParsedItem['measure']
  count: number | null
  countUnit: ParsedItem['countUnit']
  pricePaise?: number
  status?: string
  reason?: string
  variantIds?: string[]
  confirmReasons?: string[]
}

export interface UtteranceCase {
  name: string
  lang: LangCode
  text: string
  /** Added to the catalogue first, for sizes the seed products do not have. */
  ownerProducts?: NewProductInput[]
  /** A mistake the real model made. It does not change what is expected of it. */
  knownLimitation?: {
    note: string
    observedReply: WireResponse
    /** What the app must ask about when it gets that reply. */
    confirmReasons: string[]
  }
  /** Written by hand: a correct reply, or a bad one when `expected.error` is set. */
  modelResponse: WireResponse
  expected: {
    /** The parser must fail with this code, after its one retry. */
    error?: string
    intent: string
    items: ExpectedItem[]
    /** The intent's items are not looked up in the catalogue. */
    unresolved?: boolean
    customer?: { name: string | null; phone: string | null }
    answer?: { text: string; yesNo: string | null }
    removalReasonHint?: string | null
  }
}

export function loadUtterances(): UtteranceCase[] {
  const folder = new URL('../utterances/', import.meta.url)
  return readdirSync(folder)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(new URL(file, folder), 'utf8')) as UtteranceCase)
}

/**
 * Creates a case's owner products. Their IDs are random, so the returned
 * function lists variant IDs with each of those written as `owner:<name>`.
 */
export async function addOwnerProducts(
  repository: CatalogueRepository,
  inputs: readonly NewProductInput[] = [],
): Promise<(result: LookupResult) => string[]> {
  const names = new Map<string, string>()
  for (const input of inputs) {
    const product = await repository.addProduct(input)
    for (const variant of product.variants) names.set(variant.id, `owner:${input.name}`)
  }
  return (result) => variantIds(result).map((id) => names.get(id) ?? id)
}

export function wireItem(overrides: Partial<WireItem> = {}): WireItem {
  return {
    spoken_text: 'ek kilo chini',
    phrase: 'chini',
    quantity: 1,
    unit: 'kg',
    count: null,
    price_rupees: null,
    matched_product_id: 'sugar',
    confidence: 0.9,
    ...overrides,
  }
}

export function wireResponse(overrides: Partial<WireResponse> = {}): WireResponse {
  return {
    intent: 'add_items',
    items: [wireItem()],
    customer: { name: null, phone: null },
    answer: null,
    removal_reason: null,
    ...overrides,
  }
}

export function jsonResponse(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return new Response(text, { status, headers })
}

/** A fetch that returns each response in turn and records every call. */
export function fakeFetch(...replies: Array<Response | Error>) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = []
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), init })
    const reply = replies[Math.min(calls.length, replies.length) - 1]
    if (!reply) throw new Error('no reply configured')
    if (reply instanceof Error) throw reply
    return reply.clone()
  }
  return { fetch, calls }
}
