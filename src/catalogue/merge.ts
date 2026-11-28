import { normalizeText } from './normalize'
import type { OwnerOverride, OwnerProduct, Preference, Product, SeedProduct } from './types'

/** Automatically learned aliases are not changes the owner made on purpose. */
function isExplicitChange(override: OwnerOverride): boolean {
  return !(override.kind === 'aliasAdd' && override.learned)
}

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
 * Retired items are left out unless the owner explicitly changed or selected
 * them. Preferences record selections only, never what was merely offered.
 */
export function mergeCatalogue(
  seed: readonly SeedProduct[],
  ownerProducts: readonly OwnerProduct[],
  overrides: readonly OwnerOverride[],
  preferences: readonly Preference[],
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
    const selected = preferences.filter((preference) => preference.productId === source.id)
    if (source.retired && selected.length === 0 && !own.some(isExplicitChange)) continue

    const product: Product = structuredClone(source)
    // Learned aliases still apply to a product that is available.
    applyOverrides(product, own)
    product.variants = product.variants.filter(
      (variant) =>
        !variant.retired ||
        selected.some((preference) => preference.variantId === variant.id) ||
        own.some((override) => override.kind === 'price' && override.variantId === variant.id),
    )
    if (product.variants.length > 0) catalogue.push(product)
  }
  return catalogue
}
