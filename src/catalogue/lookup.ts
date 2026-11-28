import { normalizeText, sameSize } from './normalize'
import type { Candidate, ChoiceReason, LookupQuery, LookupResult, Preference, Product } from './types'
import { assertSize, productNames } from './validate'

export function preferenceKey(phrase: string, productId: string, variantId: string): string {
  return JSON.stringify([phrase, productId, variantId])
}

/** True when the normalised phrase is exactly one of the product's names or aliases. */
export function matchesPhrase(product: Product, normalizedPhrase: string): boolean {
  const terms = [...productNames(product), ...Object.values(product.aliases).flat()]
  return terms.some((term) => normalizeText(term) === normalizedPhrase)
}

/** Most recently chosen first, then never chosen; ties are ordered by ID. */
function byRank(a: Candidate, b: Candidate): number {
  return (
    (b.lastSelectedAt ?? -Infinity) - (a.lastSelectedAt ?? -Infinity) ||
    a.productId.localeCompare(b.productId, 'en') ||
    a.variantId.localeCompare(b.variantId, 'en')
  )
}

/** Pure and read-only. */
export function findCandidates(
  catalogue: readonly Product[],
  preferences: readonly Preference[],
  query: LookupQuery,
): LookupResult {
  const { size } = query
  if (size) assertSize(size)

  const phrase = normalizeText(query.phrase)
  if (phrase === '') return { query, status: 'none' }

  const everyVariant = catalogue
    .filter((product) => matchesPhrase(product, phrase))
    .flatMap((product) => product.variants.map((variant) => ({ product, variant })))

  const sized = size
    ? everyVariant.filter(({ variant }) =>
        sameSize(size, { value: variant.packSize, unit: variant.unit }),
      )
    : everyVariant
  const sizeUnavailable = size !== undefined && sized.length === 0

  const candidates = (sizeUnavailable ? everyVariant : sized)
    .map(({ product, variant }): Candidate => {
      const key = preferenceKey(phrase, product.id, variant.id)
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

  const [second, ...others] = rest
  if (!second) return { query, status: 'unique', match: first }
  if (first.lastSelectedAt === null) return choose('no_preference')
  if (second.lastSelectedAt === first.lastSelectedAt) return choose('tied_preference')

  return { query, status: 'needs_confirmation', suggested: first, alternatives: [second, ...others] }
}
