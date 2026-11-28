import { normalizeText, sameSize } from './normalize'
import { UNITS } from './types'
import type { Product, Size, Variant } from './types'

/** Codes, not messages: the UI translates them through src/i18n. */
export type CatalogueErrorCode =
  | 'blank_text'
  | 'invalid_size'
  | 'invalid_price'
  | 'duplicate_name'
  | 'duplicate_size'
  | 'alias_is_name'
  | 'unknown_product'
  | 'unknown_variant'
  | 'choice_not_offered'

export class CatalogueError extends Error {
  readonly code: CatalogueErrorCode

  constructor(code: CatalogueErrorCode) {
    super(code)
    this.name = 'CatalogueError'
    this.code = code
  }
}

/** Returns the normalised text. */
export function assertText(text: string): string {
  const normalized = normalizeText(text)
  if (normalized === '') throw new CatalogueError('blank_text')
  return normalized
}

export function assertPrice(pricePaise: number): void {
  if (!Number.isSafeInteger(pricePaise) || pricePaise <= 0) {
    throw new CatalogueError('invalid_price')
  }
}

export function assertSize(size: Size): void {
  if (!Number.isFinite(size.value) || size.value <= 0 || !UNITS.includes(size.unit)) {
    throw new CatalogueError('invalid_size')
  }
}

export function assertVariant(variant: Variant, existing: readonly Variant[]): void {
  const size: Size = { value: variant.packSize, unit: variant.unit }
  assertSize(size)
  assertPrice(variant.pricePaise)
  if (existing.some((other) => sameSize(size, { value: other.packSize, unit: other.unit }))) {
    throw new CatalogueError('duplicate_size')
  }
}

export function productNames(product: Product): string[] {
  return [product.name, ...Object.values(product.localNames)]
}

export function assertUniqueName(
  name: string,
  catalogue: readonly Product[],
  ownProductId?: string,
): void {
  const normalized = assertText(name)
  const taken = catalogue.some(
    (product) =>
      product.id !== ownProductId &&
      productNames(product).some((other) => normalizeText(other) === normalized),
  )
  if (taken) throw new CatalogueError('duplicate_name')
}
