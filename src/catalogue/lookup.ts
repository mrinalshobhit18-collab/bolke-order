import { normalizeText, sameSize } from './normalize'
import type {
  Candidate,
  ChoiceReason,
  LookupQuery,
  LookupResult,
  ParserProposal,
  Preference,
  Product,
  Rejection,
  Variant,
} from './types'
import { assertSize, productNames } from './validate'

/** Identifies a phrase-product-variant association, for preferences and rejections. */
export function associationKey(phrase: string, productId: string, variantId: string): string {
  return JSON.stringify([phrase, productId, variantId])
}

/** True when the normalised phrase is exactly one of the product's names or aliases. */
export function matchesPhrase(product: Product, normalizedPhrase: string): boolean {
  const terms = [...productNames(product), ...Object.values(product.aliases).flat()]
  return terms.some((term) => normalizeText(term) === normalizedPhrase)
}

/**
 * Eligible before rejected. Eligible ones are ordered by latest selection; a
 * rejected item's old preference does not rank it. Ties are ordered by ID.
 */
function byRank(a: Candidate, b: Candidate): number {
  const rank = (item: Candidate) => (item.rejected ? -Infinity : (item.lastSelectedAt ?? -1))
  return (
    Number(a.rejected) - Number(b.rejected) ||
    // `||` also covers the NaN from comparing two rejected items.
    rank(b) - rank(a) ||
    a.productId.localeCompare(b.productId, 'en') ||
    a.variantId.localeCompare(b.variantId, 'en')
  )
}

interface Match {
  product: Product
  variant: Variant
  aliasMatched: boolean
}

/**
 * Every variant matched by name or alias, plus the parser's proposals. A
 * proposal can add candidates but never remove one. Unknown IDs are ignored.
 */
function collectMatches(
  catalogue: readonly Product[],
  phrase: string,
  proposed: readonly ParserProposal[],
): Match[] {
  const matches = new Map<string, Match>()
  const add = (product: Product, variant: Variant, aliasMatched: boolean) => {
    const id = JSON.stringify([product.id, variant.id])
    if (!matches.has(id)) matches.set(id, { product, variant, aliasMatched })
  }

  for (const product of catalogue) {
    if (matchesPhrase(product, phrase)) {
      for (const variant of product.variants) add(product, variant, true)
    }
  }
  for (const proposal of proposed) {
    const product = catalogue.find((item) => item.id === proposal.productId)
    for (const variant of product?.variants ?? []) {
      if (proposal.variantId === undefined || proposal.variantId === variant.id) {
        add(product!, variant, false)
      }
    }
  }
  return [...matches.values()]
}

/** Pure and read-only. */
export function findCandidates(
  catalogue: readonly Product[],
  preferences: readonly Preference[],
  rejections: readonly Rejection[],
  query: LookupQuery,
  proposed: readonly ParserProposal[] = [],
): LookupResult {
  const { size } = query
  if (size) assertSize(size)

  const phrase = normalizeText(query.phrase)
  if (phrase === '') return { query, status: 'none' }

  // Rejected items stay in until the end, so that removing one can never make
  // another look like the only match.
  const everyVariant = collectMatches(catalogue, phrase, proposed)

  const sized = size
    ? everyVariant.filter(({ variant }) =>
        sameSize(size, { value: variant.packSize, unit: variant.unit }),
      )
    : everyVariant
  const sizeUnavailable = size !== undefined && sized.length === 0

  const candidates = (sizeUnavailable ? everyVariant : sized)
    .map(({ product, variant, aliasMatched }): Candidate => {
      const key = associationKey(phrase, product.id, variant.id)
      return {
        productId: product.id,
        variantId: variant.id,
        brand: product.brand,
        line: product.line,
        name: product.name,
        localNames: { ...product.localNames },
        packSize: variant.packSize,
        unit: variant.unit,
        saleType: variant.saleType,
        pricePaise: variant.pricePaise,
        sizeMatched: size ? !sizeUnavailable : null,
        lastSelectedAt: preferences.find((item) => item.key === key)?.lastSelectedAt ?? null,
        aliasMatched,
        rejected: rejections.some((item) => item.active && item.key === key),
      }
    })
    .sort(byRank)

  const [first, ...rest] = candidates
  if (!first) return { query, status: 'none' }

  const choose = (reason: ChoiceReason): LookupResult => ({
    query,
    status: 'needs_choice',
    reason,
    candidates: [first, ...rest],
  })

  if (sizeUnavailable) return choose('size_unavailable')
  // Rejected items sort last, so a rejected first item means they all are.
  if (first.rejected) return choose('all_rejected')

  const [second, ...others] = rest
  if (!second) {
    return first.aliasMatched
      ? { query, status: 'unique', match: first }
      : {
          query,
          status: 'needs_confirmation',
          reason: 'unverified_match',
          suggested: first,
          alternatives: [],
        }
  }
  if (first.lastSelectedAt === null) return choose('no_preference')
  if (!second.rejected && second.lastSelectedAt === first.lastSelectedAt) {
    return choose('tied_preference')
  }

  return {
    query,
    status: 'needs_confirmation',
    reason: 'preference',
    suggested: first,
    alternatives: [second, ...others],
  }
}
