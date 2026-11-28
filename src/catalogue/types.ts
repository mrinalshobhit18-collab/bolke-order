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

export interface Candidate extends ItemRef {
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
}

export type ChoiceReason = 'no_preference' | 'tied_preference' | 'size_unavailable'

/**
 * Only `unique` has a `match`. A remembered preference is only ever a
 * `suggested` item, which the owner must confirm before it joins an order.
 */
export type LookupResult = { query: LookupQuery } & (
  | { status: 'none' }
  | { status: 'unique'; match: Candidate }
  | {
      status: 'needs_confirmation'
      suggested: Candidate
      /** Excludes `suggested`. Show these if the owner rejects it. */
      alternatives: [Candidate, ...Candidate[]]
    }
  | { status: 'needs_choice'; reason: ChoiceReason; candidates: [Candidate, ...Candidate[]] }
)
