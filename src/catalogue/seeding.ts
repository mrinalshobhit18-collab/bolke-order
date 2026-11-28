import type { CatalogueDB } from './db'
import { SEED_PRODUCTS, SEED_VERSION } from './seed/products'
import type { SeedProduct } from './types'

const SEED_VERSION_KEY = 'seedVersion'

/**
 * Brings the default catalogue up to date. The transaction covers only the
 * seed and meta stores, so it cannot write owner data. Returns true if it wrote.
 */
export function syncSeedCatalogue(
  db: CatalogueDB,
  products: readonly SeedProduct[] = SEED_PRODUCTS,
  version: number = SEED_VERSION,
): Promise<boolean> {
  return db.transaction('rw', db.seedProducts, db.meta, async () => {
    const stored = await db.meta.get(SEED_VERSION_KEY)
    // An equal or newer version means older app code must not overwrite it.
    if (stored && stored.value >= version) return false

    // Removed products stay in the bundle marked `retired`, so nothing is deleted.
    await db.seedProducts.bulkPut([...products])
    await db.meta.put({ key: SEED_VERSION_KEY, value: version })
    return true
  })
}
