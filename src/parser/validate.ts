/** Checks a model reply before any of it is trusted. */
import { normalizeText } from '../catalogue/normalize'
import { REMOVAL_REASONS } from '../catalogue/types'
import { INTENTS, WIRE_UNITS, YES_NO } from './contract'
import type { Intent, WireItem, WireResponse, WireUnit } from './contract'

export type Validation = { ok: true; value: WireResponse } | { ok: false; problem: string }

const INTENTS_WITH_ITEMS: readonly Intent[] = [
  'add_items',
  'remove_item',
  'change_quantity',
  'new_product',
]

const MEASURE_UNITS: readonly WireUnit[] = ['g', 'kg', 'ml', 'l']

class Invalid extends Error {}

function check(condition: boolean, problem: string): asserts condition {
  if (!condition) throw new Invalid(problem)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return list.some((item) => item === value)
}

/** A string with at least one letter or digit. */
function text(value: unknown, name: string): string {
  check(typeof value === 'string' && normalizeText(value) !== '', `${name}: expected text`)
  return value
}

function optionalText(value: unknown, name: string): string | null {
  return value === null ? null : text(value, name)
}

function optionalPositive(value: unknown, name: string): number | null {
  if (value === null) return null
  check(
    typeof value === 'number' && Number.isFinite(value) && value > 0,
    `${name}: expected a positive number or null`,
  )
  return value
}

/** True when `part` appears in `whole` on word boundaries. */
function contains(whole: string, part: string): boolean {
  return ` ${normalizeText(whole)} `.includes(` ${normalizeText(part)} `)
}

function readItem(value: unknown, transcript: string): WireItem {
  check(isRecord(value), 'items: expected objects')

  const spoken_text = text(value.spoken_text, 'spoken_text')
  const phrase = text(value.phrase, 'phrase')
  // The exact words are what preferences and rejections are keyed on, so a
  // translated, transliterated or corrected phrase is not acceptable.
  check(contains(transcript, spoken_text), 'spoken_text: not verbatim from the text')
  check(contains(spoken_text, phrase), 'phrase: not verbatim from spoken_text')

  const quantity = optionalPositive(value.quantity, 'quantity')
  const { unit } = value
  check(unit === null || isOneOf(WIRE_UNITS, unit), 'unit: not a known value')

  const count = optionalPositive(value.count, 'count')
  check(
    count === null || (quantity !== null && unit !== null && MEASURE_UNITS.includes(unit)),
    'count: only allowed beside a weight or volume',
  )

  const price_rupees = optionalPositive(value.price_rupees, 'price_rupees')
  check(price_rupees === null || Math.round(price_rupees * 100) > 0, 'price_rupees: below 1 paisa')

  const { confidence } = value
  check(
    typeof confidence === 'number' && confidence >= 0 && confidence <= 1,
    'confidence: expected 0 to 1',
  )

  return {
    spoken_text,
    phrase,
    quantity,
    unit,
    count,
    price_rupees,
    matched_product_id: optionalText(value.matched_product_id, 'matched_product_id'),
    confidence,
  }
}

function readCustomer(value: unknown): WireResponse['customer'] {
  check(isRecord(value), 'customer: expected an object')
  return {
    name: optionalText(value.name, 'customer.name'),
    phone: optionalText(value.phone, 'customer.phone'),
  }
}

function readAnswer(value: unknown, transcript: string): WireResponse['answer'] {
  if (value === null) return null
  check(isRecord(value), 'answer: expected an object or null')
  const { yes_no } = value
  check(yes_no === null || isOneOf(YES_NO, yes_no), 'answer.yes_no: not a known value')
  const answer = text(value.text, 'answer.text')
  // The answer picks a product or a customer, so it must be what was said.
  check(contains(transcript, answer), 'answer.text: not verbatim from the text')
  return { text: answer, yes_no }
}

function read(value: unknown, transcript: string): WireResponse {
  check(isRecord(value), 'response: expected an object')

  const { intent, items, removal_reason } = value
  check(isOneOf(INTENTS, intent), 'intent: not a known value')
  check(Array.isArray(items), 'items: expected a list')
  check(
    removal_reason === null || isOneOf(REMOVAL_REASONS, removal_reason),
    'removal_reason: not a known value',
  )

  // `unknown` means "ignore this", so whatever came with it is dropped.
  const parsed =
    intent === 'unknown' ? [] : items.map((item: unknown) => readItem(item, transcript))
  check(parsed.length > 0 || !INTENTS_WITH_ITEMS.includes(intent), 'items: none given')

  const answer = readAnswer(value.answer, transcript)
  check(intent !== 'answer' || answer !== null, 'answer: missing')

  return {
    intent,
    items: parsed,
    customer: readCustomer(value.customer),
    answer,
    removal_reason,
  }
}

/** One bad field fails the whole reply, so that no item is silently dropped. */
export function validateResponse(value: unknown, transcript: string): Validation {
  try {
    return { ok: true, value: read(value, transcript) }
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, problem: error.message }
    throw error
  }
}
