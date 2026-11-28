import { CatalogueDB } from '../../src/catalogue/db'
import { createRepository } from '../../src/catalogue/repository'
import { syncSeedCatalogue } from '../../src/catalogue/seeding'
import type { ItemRef, LookupResult } from '../../src/catalogue/types'

let databaseCount = 0

export function freshName(): string {
  databaseCount += 1
  return `test-${databaseCount}-${crypto.randomUUID()}`
}

/** A seeded database with a clock that advances on every read. */
export async function setup() {
  const db = new CatalogueDB(freshName())
  await syncSeedCatalogue(db)
  let time = 1000
  const repository = createRepository(db, { now: () => ++time })
  return { db, repository }
}

export function ref(productId: string, size: string): ItemRef {
  return { productId, variantId: `${productId}--${size}` }
}

export const GOLD_2L = ref('safola-gold', '2l')
export const TOTAL_2L = ref('safola-total', '2l')

export const SAFOLA_2L = { phrase: 'safola', size: { value: 2, unit: 'l' as const } }

/** Variant IDs of every candidate in a result, suggestion first. */
export function variantIds(result: LookupResult): string[] {
  switch (result.status) {
    case 'none':
      return []
    case 'unique':
      return [result.match.variantId]
    case 'needs_confirmation':
      return [result.suggested, ...result.alternatives].map((item) => item.variantId)
    case 'needs_choice':
      return result.candidates.map((item) => item.variantId)
  }
}
