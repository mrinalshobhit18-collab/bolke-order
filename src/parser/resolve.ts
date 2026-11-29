/**
 * Looks up each parsed item through M1's `findByAlias`. Read-only: it records
 * no selection or removal, and nothing here adds a line to an order.
 */
import type { CatalogueRepository } from '../catalogue/repository'
import type { Candidate, LookupResult, ParserProposal, Size } from '../catalogue/types'
import type { Intent, ParsedItem, ParsedOrder } from './contract'
import { normalizeText } from '../catalogue/normalize'
import { sameDimension, toBaseValue, trimPhrase } from './units'

export type ConfirmReason =
  | 'not_unique'
  | 'low_confidence'
  | 'unrecognized_unit'
  | 'unclear_quantity'
  | 'unusual_quantity'

export interface ResolvedItem {
  item: ParsedItem
  /** Unchanged from M1. `lookup.query` is exactly what was sent. */
  lookup: LookupResult
  /**
   * If this is not empty, the owner must be asked, even for a unique match.
   * With `unclear_quantity`, ask for the quantity before using `quantityFor`:
   * it cannot know about a number that is missing.
   */
  confirmReasons: ConfirmReason[]
}

export type ResolveResult =
  | { ok: true; items: ResolvedItem[] }
  | { ok: false; error: { code: 'catalogue_error' } }

export type OrderQuantity =
  | { kind: 'packs'; count: number }
  | { kind: 'amount'; size: Size }
  | { kind: 'unclear' }

/** Intents whose items name something in the catalogue. */
const LOOKUP_INTENTS: readonly Intent[] = ['add_items', 'remove_item', 'change_quantity']

const MIN_CONFIDENCE = 0.7
/** SPEC.md: over 20 units or 10 kg. The same limit is applied to 10 litres. */
const MAX_COUNT = 20
const MAX_BASE_MEASURE = 10_000

type Finder = Pick<CatalogueRepository, 'findByAlias'>
type Priced = Pick<Candidate, 'saleType' | 'packSize' | 'unit'>

/** How much of an item was asked for, once it is known which item it is. */
export function quantityFor(candidate: Priced, item: ParsedItem): OrderQuantity {
  const unclear: OrderQuantity = { kind: 'unclear' }
  const { measure, count, countUnit } = item
  if (item.unrecognizedUnit) return unclear

  if (candidate.saleType === 'pack') {
    // "6 piece" of a pack of six could mean six pieces or six packs. Ask, and
    // never convert pieces into packs.
    if (countUnit === 'piece' && candidate.unit === 'piece' && candidate.packSize > 1) {
      return unclear
    }
    const otherSize =
      measure !== null &&
      !(
        sameDimension(measure.unit, candidate.unit) &&
        toBaseValue(measure.value, measure.unit) ===
          toBaseValue(candidate.packSize, candidate.unit)
      )
    return otherSize ? unclear : { kind: 'packs', count: count ?? 1 }
  }

  if (measure) {
    return sameDimension(measure.unit, candidate.unit)
      ? { kind: 'amount', size: { value: measure.value * (count ?? 1), unit: measure.unit } }
      : unclear
  }
  // Loose goods counted one by one.
  if (candidate.unit === 'piece' && count !== null && countUnit !== 'packet') {
    return { kind: 'amount', size: { value: count, unit: 'piece' } }
  }
  // "do chini" does not say two of what.
  return count === null
    ? { kind: 'amount', size: { value: candidate.packSize, unit: candidate.unit } }
    : unclear
}

function candidatesOf(result: LookupResult): Candidate[] {
  switch (result.status) {
    case 'none':
      return []
    case 'unique':
      return [result.match]
    case 'needs_confirmation':
      return [result.suggested, ...result.alternatives]
    case 'needs_choice':
      return result.candidates
  }
}

/**
 * A spoken weight or volume is a pack size for packed goods ("Safola do litre")
 * but an amount for loose goods ("do kilo chini"). So the first lookup has no
 * size, to see which kind the candidates are. Rejected candidates count too, so
 * that a rejection cannot change how the words are read.
 */
async function lookUp(item: ParsedItem, catalogue: Finder): Promise<LookupResult> {
  const { phrase, measure } = item
  const proposed: ParserProposal[] = item.proposal ? [item.proposal] : []
  const unsized = await catalogue.findByAlias({ phrase }, proposed)
  const candidates = candidatesOf(unsized)
  if (!measure || candidates.length === 0) return unsized

  const isLooseAmount = (candidate: Candidate) =>
    candidate.saleType === 'loose' && sameDimension(candidate.unit, measure.unit)
  const allLoose = candidates.every(isLooseAmount)
  // With both kinds, filtering by size could silently drop one of them: "ek
  // kilo atta" must not hide the packed atta.
  const mixed =
    candidates.some(isLooseAmount) && candidates.some((candidate) => candidate.saleType === 'pack')

  return allLoose || mixed ? unsized : catalogue.findByAlias({ phrase, size: measure }, proposed)
}

function isUnusual({ measure, count }: ParsedItem): boolean {
  if ((count ?? 0) > MAX_COUNT) return true
  return (
    measure !== null &&
    toBaseValue(measure.value, measure.unit) * (count ?? 1) > MAX_BASE_MEASURE
  )
}

/** A word such as "wala", which `trimPhrase` removes from the end of a phrase. */
const isParticle = (word: string) => trimPhrase(`item ${word}`) === 'item'

/** The words of the item's segment before and after the product, without particles. */
function wordsAround({ spokenText, phrase }: ParsedItem): { before: number; after: number } {
  const spoken = normalizeText(spokenText).split(' ')
  const product = normalizeText(phrase).split(' ')
  const start = spoken.findIndex((_, index) =>
    product.every((word, offset) => spoken[index + offset] === word),
  )
  if (start === -1) return { before: 0, after: 0 }
  const count = (words: string[]) => words.filter((word) => !isParticle(word)).length
  return {
    before: count(spoken.slice(0, start)),
    after: count(spoken.slice(start + product.length)),
  }
}

/**
 * The model sometimes leaves out a spoken number. This only decides whether to
 * ask: it never reads or fills in the number, so it needs no number words.
 * With nothing returned, any other word is suspect. With only a weight or
 * volume, words on both sides suggest two numbers, as in "do Safola do litre".
 */
function numberMayBeMissing(item: ParsedItem): boolean {
  if (item.count !== null) return false
  const { before, after } = wordsAround(item)
  return item.measure ? before > 0 && after > 0 : before + after > 0
}

function confirmReasons(intent: Intent, item: ParsedItem, lookup: LookupResult): ConfirmReason[] {
  const reasons: ConfirmReason[] = []
  if (lookup.status !== 'unique') reasons.push('not_unique')
  if (item.confidence < MIN_CONFIDENCE) reasons.push('low_confidence')
  // A removal does not order anything, so its quantity is not checked.
  if (intent === 'remove_item') return reasons

  if (item.unrecognizedUnit) reasons.push('unrecognized_unit')
  // An unknown unit already explains why the match's quantity is unclear.
  const unclearForMatch =
    !item.unrecognizedUnit &&
    lookup.status === 'unique' &&
    quantityFor(lookup.match, item).kind === 'unclear'
  if (unclearForMatch || numberMayBeMissing(item)) reasons.push('unclear_quantity')
  if (isUnusual(item)) reasons.push('unusual_quantity')
  return reasons
}

/** Never rejects. */
export async function resolveItems(order: ParsedOrder, catalogue: Finder): Promise<ResolveResult> {
  if (!LOOKUP_INTENTS.includes(order.intent)) return { ok: true, items: [] }
  try {
    const items: ResolvedItem[] = []
    for (const item of order.items) {
      const lookup = await lookUp(item, catalogue)
      items.push({ item, lookup, confirmReasons: confirmReasons(order.intent, item, lookup) })
    }
    return { ok: true, items }
  } catch {
    return { ok: false, error: { code: 'catalogue_error' } }
  }
}
