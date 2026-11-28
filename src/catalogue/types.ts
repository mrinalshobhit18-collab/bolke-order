import type { LangCode } from '../shared/languages'

export const UNITS = ['g', 'kg', 'ml', 'l', 'piece', 'packet'] as const
export type Unit = (typeof UNITS)[number]

export type SaleType = 'pack' | 'loose'

export interface Variant {
  id: string
  /** For loose goods, the quantity the price applies to. */
  packSize: number
  unit: Unit
  saleType: SaleType
  pricePaise: number
  retired?: boolean
}

export interface Product {
  id: string
  brand: string | null
  /** The product line, such as 'Gold' or 'Total'. SPEC.md calls this "variant". */
  line: string | null
  /** Fallback display name. */
  name: string
  localNames: Partial<Record<LangCode, string>>
  aliases: Partial<Record<LangCode, string[]>>
  variants: Variant[]
  retired?: boolean
}

export interface SeedProduct extends Product {
  localNames: Record<LangCode, string>
  aliases: Record<LangCode, string[]>
}

export interface OwnerProduct extends Product {
  createdAt: number
  updatedAt: number
}

export type OverrideChange =
  | {
      kind: 'aliasAdd'
      lang: LangCode
      text: string
      /** Saved automatically after a selection, so not an explicit owner change. */
      learned?: boolean
    }
  | { kind: 'aliasHide'; lang: LangCode; text: string }
  | { kind: 'name'; lang: LangCode | null; value: string }
  | { kind: 'price'; variantId: string; pricePaise: number }
  | { kind: 'variantAdd'; variant: Variant }

export type OwnerOverride = { key: string; productId: string; updatedAt: number } & OverrideChange

export interface Preference {
  key: string
  /** Normalised. */
  phrase: string
  productId: string
  variantId: string
  /** Kept as history. It does not affect ranking. */
  count: number
  lastSelectedAt: number
}

/**
 * Negative feedback: the owner said this item was wrong for this phrase.
 * It is kept apart from preferences and never preserves a retired item.
 */
export interface Rejection {
  key: string
  /** Normalised. */
  phrase: string
  productId: string
  variantId: string
  rejectedAt: number
  /** False once a later explicit owner decision has reversed it. */
  active: boolean
}

export interface Size {
  value: number
  unit: Unit
}

export interface LookupQuery {
  phrase: string
  size?: Size
}

export interface ItemRef {
  productId: string
  variantId: string
}

/** A match suggested by the language model. Without a variant ID, any variant. */
export interface ParserProposal {
  productId: string
  variantId?: string
}

export interface CandidateDetails extends ItemRef {
  brand: string | null
  line: string | null
  name: string
  localNames: Partial<Record<LangCode, string>>
  packSize: number
  unit: Unit
  saleType: SaleType
  pricePaise: number
  /** null when no size was requested. */
  sizeMatched: boolean | null
  /** For this phrase and exact variant. */
  lastSelectedAt: number | null
  /** False when only the parser proposed this product. */
  aliasMatched: boolean
}

export type EligibleCandidate = CandidateDetails & { rejected: false }
/** May only be shown as a deliberate manual choice, marked as rejected. */
export type RejectedCandidate = CandidateDetails & { rejected: true }
export type Candidate = EligibleCandidate | RejectedCandidate

export type ChoiceReason =
  | 'no_preference'
  | 'tied_preference'
  | 'size_unavailable'
  | 'all_rejected'

/**
 * Only `unique` has a `match`. Anything in `suggested` must be confirmed by the
 * owner before it joins an order. Neither can hold a rejected candidate.
 */
export type LookupResult = { query: LookupQuery } & (
  | { status: 'none' }
  | { status: 'unique'; match: EligibleCandidate }
  | {
      status: 'needs_confirmation'
      reason: 'preference'
      suggested: EligibleCandidate
      /** Excludes `suggested`. Show these if the owner declines it. */
      alternatives: [Candidate, ...Candidate[]]
    }
  | {
      status: 'needs_confirmation'
      /** The only candidate, and no name or alias matched it. */
      reason: 'unverified_match'
      suggested: EligibleCandidate
      alternatives: []
    }
  | { status: 'needs_choice'; reason: ChoiceReason; candidates: [Candidate, ...Candidate[]] }
)

export const REMOVAL_REASONS = [
  'wrong_product',
  'changed_mind',
  'duplicate',
  'out_of_stock',
  'unclear',
] as const
export type RemovalReason = (typeof REMOVAL_REASONS)[number]

/** How an order line was matched. Order lines must keep this unchanged. */
export interface MatchProvenance extends ItemRef {
  /** The exact phrase and size sent to lookup. Null if no phrase was used. */
  query: LookupQuery | null
  /** The original words. Null if not spoken. */
  spokenText: string | null
  lang: LangCode
  addedBy: 'auto_unique' | 'owner_confirmed' | 'owner_chosen'
}
