/** What each card is, and the only ways a line can join the order. */
import type { SelectionInput } from '../catalogue/repository'
import type { Candidate, ItemRef, LookupResult, Unit } from '../catalogue/types'
import { quantityFor } from '../parser/resolve'
import type { ResolvedItem } from '../parser/resolve'
import { sameDimension } from '../parser/units'
import type { LangCode } from '../shared/languages'
import type {
  AcceptedLine,
  AddedBy,
  Line,
  LineQuantity,
  PendingLine,
  QuantityEntry,
} from './types'

export type Acceptance =
  | { ok: true; line: AcceptedLine }
  | { ok: false; needs: 'product' | 'quantity' | 'unusual' }

export interface Answer {
  /** What the owner entered. It replaces anything read from the words. */
  ownerQuantity?: LineQuantity
  /** The owner said yes to an unusual quantity. */
  unusualConfirmed?: boolean
}

/** Every candidate to show, suggestion first. */
export function offeredCandidates(lookup: LookupResult): Candidate[] {
  switch (lookup.status) {
    case 'none':
      return []
    case 'unique':
      return [lookup.match]
    case 'needs_confirmation':
      return [lookup.suggested, ...lookup.alternatives]
    case 'needs_choice':
      return lookup.candidates
  }
}

/**
 * True when the owner must say which product it is. A waiting line with no
 * reason at all (possible after a second lookup) is also confirmed by product.
 */
export function asksProduct({ lookup, confirmReasons }: ResolvedItem): boolean {
  return (
    lookup.status !== 'unique' ||
    confirmReasons.length === 0 ||
    confirmReasons.includes('low_confidence')
  )
}

/**
 * True when no quantity may be used until the owner enters one. A flagged item
 * is never given `quantityFor`'s default. The last check matters after a
 * choice: `resolveItems` could not test a match it did not have yet.
 */
export function needsOwnerQuantity(
  { item, confirmReasons }: ResolvedItem,
  candidate: Candidate,
): boolean {
  return (
    confirmReasons.includes('unclear_quantity') ||
    confirmReasons.includes('unrecognized_unit') ||
    quantityFor(candidate, item).kind === 'unclear'
  )
}

/** How the owner's tap on a candidate is recorded in the line's provenance. */
export function addedByFor({ lookup }: ResolvedItem, candidate: Candidate): AddedBy {
  const confirms =
    lookup.status === 'unique' ||
    (lookup.status === 'needs_confirmation' &&
      lookup.suggested.productId === candidate.productId &&
      lookup.suggested.variantId === candidate.variantId)
  return confirms ? 'owner_confirmed' : 'owner_chosen'
}

/** A yellow card, or a red one if nothing matched. Never part of the order. */
export function waitingLine(id: string, resolved: ResolvedItem, lang: LangCode): Line {
  const { lookup } = resolved
  if (lookup.status === 'none') return { id, resolved, lang, status: 'unmatched' }
  return {
    id,
    resolved,
    lang,
    status: 'pending',
    picked:
      lookup.status === 'unique' && !asksProduct(resolved)
        ? { candidate: lookup.match, addedBy: 'owner_confirmed' }
        : null,
    entry: null,
    editing: false,
    saving: false,
    stale: null,
  }
}

/** The only way a line joins the order. */
export function acceptLine(line: PendingLine, answer: Answer = {}): Acceptance {
  const { id, resolved, lang, picked, stale } = line
  if (stale || !picked) return { ok: false, needs: 'product' }
  const { candidate, addedBy } = picked

  let quantity = answer.ownerQuantity
  if (!quantity) {
    const read = quantityFor(candidate, resolved.item)
    if (needsOwnerQuantity(resolved, candidate) || read.kind === 'unclear') {
      return { ok: false, needs: 'quantity' }
    }
    if (resolved.confirmReasons.includes('unusual_quantity') && !answer.unusualConfirmed) {
      return { ok: false, needs: 'unusual' }
    }
    quantity = read
  }

  return {
    ok: true,
    line: {
      id,
      resolved,
      lang,
      status: 'accepted',
      candidate,
      quantity,
      provenance: {
        productId: candidate.productId,
        variantId: candidate.variantId,
        query: resolved.lookup.query,
        spokenText: resolved.item.spokenText,
        lang,
        addedBy,
      },
      panel: 'none',
      entry: null,
      saving: false,
      packed: false,
    },
  }
}

/** Green only for a unique match with nothing to ask about. */
export function createLine(id: string, resolved: ResolvedItem, lang: LangCode): Line {
  const line = waitingLine(id, resolved, lang)
  const { lookup, confirmReasons } = resolved
  if (line.status !== 'pending' || lookup.status !== 'unique' || confirmReasons.length > 0) {
    return line
  }
  const accepted = acceptLine({
    ...line,
    picked: { candidate: lookup.match, addedBy: 'auto_unique' },
  })
  return accepted.ok ? accepted.line : line
}

const itemRef = ({ productId, variantId }: Candidate): ItemRef => ({ productId, variantId })

/** What to teach the catalogue, or null if no product question was asked. */
export function selectionFor({ resolved, lang, picked }: PendingLine): SelectionInput | null {
  if (!picked || !asksProduct(resolved)) return null
  return {
    query: resolved.lookup.query,
    lang,
    chosen: itemRef(picked.candidate),
    offered: offeredCandidates(resolved.lookup).map(itemRef),
  }
}

const UNIT_ORDER: readonly Unit[] = ['g', 'kg', 'ml', 'l', 'piece', 'packet']

/** The product's own unit first, then others that measure the same thing. */
export function unitChoices({ unit }: Candidate): Unit[] {
  return [unit, ...UNIT_ORDER.filter((other) => other !== unit && sameDimension(unit, other))]
}

const PLAIN_NUMBER = /^(\d+(\.\d+)?|\.\d+)$/

/** The typed quantity, or null if it is not a usable one. */
export function readEntry(candidate: Candidate, entry: QuantityEntry): LineQuantity | null {
  const text = entry.value.trim()
  const value = Number(text)
  if (!PLAIN_NUMBER.test(text) || !Number.isFinite(value) || value <= 0) return null
  if (candidate.saleType === 'pack') {
    return Number.isSafeInteger(value) ? { kind: 'packs', count: value } : null
  }
  const { unit } = entry
  if (!unitChoices(candidate).includes(unit)) return null
  if ((unit === 'piece' || unit === 'packet') && !Number.isInteger(value)) return null
  return { kind: 'amount', size: { value, unit } }
}
