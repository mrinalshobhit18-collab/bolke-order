import { normalizeText } from './normalize'
import type { OwnerOverride, OwnerProduct, Product, SeedProduct } from './types'

function applyAlias(
  product: Product,
  override: Extract<OwnerOverride, { kind: 'aliasAdd' | 'aliasHide' }>,
): void {
  const normalized = normalizeText(override.text)
  if (override.kind === 'aliasHide') {
    // Lookup searches every language, so hiding must cover every language.
    for (const list of Object.values(product.aliases)) {
      const kept = list.filter((alias) => normalizeText(alias) !== normalized)
      list.splice(0, list.length, ...kept)
    }
    return
  }
  const list = (product.aliases[override.lang] ??= [])
  if (!list.some((alias) => normalizeText(alias) === normalized)) list.push(override.text)
}

function applyOverrides(product: Product, overrides: readonly OwnerOverride[]): void {
  // Added variants come first so that a price change can apply to them.
  for (const override of overrides) {
    if (override.kind === 'variantAdd') product.variants.push(structuredClone(override.variant))
  }
  for (const override of overrides) {
    switch (override.kind) {
      case 'aliasAdd':
      case 'aliasHide':
        applyAlias(product, override)
        break
      case 'name':
        if (override.lang === null) product.name = override.value
        else product.localNames[override.lang] = override.value
        break
      case 'price': {
        const variant = product.variants.find((item) => item.id === override.variantId)
        if (variant) variant.pricePaise = override.pricePaise
        break
      }
      case 'variantAdd':
        break
    }
  }
}

/**
 * Builds the catalogue the app uses. Owner values win. The inputs are not
 * changed, and the result must never be written back to the seed store.
 * Retired items are left out unless the owner has changed them.
 */
export function mergeCatalogue(
  seed: readonly SeedProduct[],
  ownerProducts: readonly OwnerProduct[],
  overrides: readonly OwnerOverride[],
): Product[] {
  const byProduct = new Map<string, OwnerOverride[]>()
  for (const override of overrides) {
    const list = byProduct.get(override.productId)
    if (list) list.push(override)
    else byProduct.set(override.productId, [override])
  }

  const catalogue: Product[] = []
  for (const source of [...seed, ...ownerProducts]) {
    const own = byProduct.get(source.id) ?? []
    if (source.retired && own.length === 0) continue

    const product: Product = structuredClone(source)
    applyOverrides(product, own)
    product.variants = product.variants.filter(
      (variant) =>
        !variant.retired ||
        own.some((override) => override.kind === 'price' && override.variantId === variant.id),
    )
    if (product.variants.length > 0) catalogue.push(product)
  }
  return catalogue
}
