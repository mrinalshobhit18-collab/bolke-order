import type { LangCode } from '../shared/languages'
import type { CatalogueDB } from './db'
import { associationKey, findCandidates, matchesPhrase } from './lookup'
import { mergeCatalogue } from './merge'
import { normalizeText } from './normalize'
import type {
  ItemRef,
  LookupQuery,
  LookupResult,
  MatchProvenance,
  OverrideChange,
  OwnerOverride,
  OwnerProduct,
  ParserProposal,
  Product,
  RemovalReason,
  SaleType,
  Unit,
  Variant,
} from './types'
import {
  CatalogueError,
  assertPrice,
  assertText,
  assertUniqueName,
  assertVariant,
  productNames,
} from './validate'

export interface NewVariantInput {
  pricePaise: number
  packSize?: number
  unit?: Unit
  saleType?: SaleType
}

export interface NewProductInput extends NewVariantInput {
  name: string
  /** The shop language the name was given in. */
  lang: LangCode
  brand?: string
  line?: string
}

export interface SelectionInput {
  query: LookupQuery
  /** The shop language, stored with any newly learned alias. */
  lang: LangCode
  chosen: ItemRef
  /** Every candidate that was offered, including the chosen one. */
  offered: readonly ItemRef[]
}

export interface RemovalInput {
  /** The owner's answer. Never infer `wrong_product` from a deletion alone. */
  reason: RemovalReason
  match: MatchProvenance
}

export interface AliasResult {
  clearedVariantId: string | null
  /** Variants still rejected for this phrase. Ask which, if none was given. */
  stillRejectedVariantIds: string[]
}

export interface RepositoryOptions {
  now?: () => number
  newId?: () => string
}

function overrideKey(productId: string, change: OverrideChange): string {
  switch (change.kind) {
    // Adding and hiding share a key, so the latest decision on a phrase wins.
    case 'aliasAdd':
    case 'aliasHide':
      return JSON.stringify(['alias', productId, normalizeText(change.text)])
    case 'name':
      return JSON.stringify(['name', productId, change.lang])
    case 'price':
      return JSON.stringify(['price', productId, change.variantId])
    case 'variantAdd':
      return JSON.stringify(['variant', productId, change.variant.id])
  }
}

function findProduct(catalogue: readonly Product[], productId: string): Product {
  const product = catalogue.find((item) => item.id === productId)
  if (!product) throw new CatalogueError('unknown_product')
  return product
}

function findVariant(product: Product, variantId: string): Variant {
  const variant = product.variants.find((item) => item.id === variantId)
  if (!variant) throw new CatalogueError('unknown_variant')
  return variant
}

/** The only public way to read or change catalogue data. */
export function createRepository(db: CatalogueDB, options: RepositoryOptions = {}) {
  const now = options.now ?? (() => Date.now())
  const newId = options.newId ?? (() => `user-${crypto.randomUUID()}`)

  const catalogueStores = [db.seedProducts, db.ownerProducts, db.ownerOverrides, db.preferences]

  /** Call inside a transaction that includes `catalogueStores`. */
  async function loadCatalogue(): Promise<Product[]> {
    const seed = await db.seedProducts.toArray()
    const owned = await db.ownerProducts.toArray()
    const overrides = await db.ownerOverrides.toArray()
    const preferences = await db.preferences.toArray()
    return mergeCatalogue(seed, owned, overrides, preferences)
  }

  async function saveOverride(productId: string, change: OverrideChange): Promise<void> {
    const record: OwnerOverride = {
      ...change,
      key: overrideKey(productId, change),
      productId,
      updatedAt: now(),
    }
    await db.ownerOverrides.put(record)
  }

  /** Call inside a read-write transaction that includes `rejections`. */
  async function deactivateRejection(key: string): Promise<boolean> {
    const rejection = await db.rejections.get(key)
    if (!rejection?.active) return false
    await db.rejections.put({ ...rejection, active: false })
    return true
  }

  /**
   * Checks stored records, not the merged catalogue, which leaves out some
   * retired items. A line for a retired item can still be reported as wrong.
   */
  async function assertStoredItem({ productId, variantId }: ItemRef): Promise<void> {
    const product =
      (await db.seedProducts.get(productId)) ?? (await db.ownerProducts.get(productId))
    if (!product) throw new CatalogueError('unknown_product')
    const added = await db.ownerOverrides.where('productId').equals(productId).toArray()
    const known =
      product.variants.some((variant) => variant.id === variantId) ||
      added.some((item) => item.kind === 'variantAdd' && item.variant.id === variantId)
    if (!known) throw new CatalogueError('unknown_variant')
  }

  /** Validates against the current catalogue and writes in the same transaction. */
  function changeCatalogue<T>(change: (catalogue: Product[]) => Promise<T>): Promise<T> {
    return db.transaction('rw', catalogueStores, async () => change(await loadCatalogue()))
  }

  function buildVariant(id: string, input: NewVariantInput): Variant {
    return {
      id,
      packSize: input.packSize ?? 1,
      unit: input.unit ?? 'piece',
      saleType: input.saleType ?? 'pack',
      pricePaise: input.pricePaise,
    }
  }

  const getCatalogue = (): Promise<Product[]> => db.transaction('r', catalogueStores, loadCatalogue)

  return {
    getCatalogue,

    async getProduct(productId: string): Promise<Product | undefined> {
      return (await getCatalogue()).find((product) => product.id === productId)
    },

    /**
     * Read-only: it never saves anything. Parser matches must come through
     * `proposed`, so that they cannot bypass a rejection or hide ambiguity.
     */
    findByAlias(
      query: LookupQuery,
      proposed: readonly ParserProposal[] = [],
    ): Promise<LookupResult> {
      return db.transaction('r', [...catalogueStores, db.rejections], async () => {
        const catalogue = await loadCatalogue()
        const phrase = normalizeText(query.phrase)
        const preferences = await db.preferences.where('phrase').equals(phrase).toArray()
        const rejections = await db.rejections.where('phrase').equals(phrase).toArray()
        return findCandidates(catalogue, preferences, rejections, query, proposed)
      })
    },

    /**
     * Records negative feedback only for `wrong_product`. It does not remove
     * the order line. Call it once for each removal.
     */
    async recordRemoval({ reason, match }: RemovalInput): Promise<{ rejectionRecorded: boolean }> {
      const { query, productId, variantId } = match
      if (reason !== 'wrong_product' || !query) return { rejectionRecorded: false }

      const stores = [db.seedProducts, db.ownerProducts, db.ownerOverrides, db.rejections]
      await db.transaction('rw', stores, async () => {
        const phrase = assertText(query.phrase)
        await assertStoredItem({ productId, variantId })
        const key = associationKey(phrase, productId, variantId)
        if ((await db.rejections.get(key))?.active) return
        await db.rejections.put({
          key,
          phrase,
          productId,
          variantId,
          rejectedAt: now(),
          active: true,
        })
      })
      return { rejectionRecorded: true }
    },

    addProduct(input: NewProductInput): Promise<OwnerProduct> {
      return changeCatalogue(async (catalogue) => {
        assertUniqueName(input.name, catalogue)
        const variant = buildVariant(newId(), input)
        assertVariant(variant, [])
        const timestamp = now()
        const name = input.name.trim()
        const product: OwnerProduct = {
          id: newId(),
          brand: input.brand ?? null,
          line: input.line ?? null,
          name,
          localNames: { [input.lang]: name },
          aliases: { [input.lang]: [name] },
          variants: [variant],
          createdAt: timestamp,
          updatedAt: timestamp,
        }
        await db.ownerProducts.add(product)
        return product
      })
    },

    addVariant(productId: string, input: NewVariantInput): Promise<Variant> {
      return changeCatalogue(async (catalogue) => {
        const product = findProduct(catalogue, productId)
        const variant = buildVariant(newId(), input)
        assertVariant(variant, product.variants)
        await saveOverride(productId, { kind: 'variantAdd', variant })
        return variant
      })
    },

    setPrice(productId: string, variantId: string, pricePaise: number): Promise<void> {
      return changeCatalogue(async (catalogue) => {
        findVariant(findProduct(catalogue, productId), variantId)
        assertPrice(pricePaise)
        await saveOverride(productId, { kind: 'price', variantId, pricePaise })
      })
    },

    /** Removes the owner's price, restoring the current default. */
    resetPrice(productId: string, variantId: string): Promise<void> {
      return changeCatalogue(async (catalogue) => {
        findVariant(findProduct(catalogue, productId), variantId)
        await db.ownerOverrides.delete(
          overrideKey(productId, { kind: 'price', variantId, pricePaise: 0 }),
        )
      })
    },

    /** `lang: null` corrects the fallback name. */
    correctName(productId: string, lang: LangCode | null, value: string): Promise<void> {
      return changeCatalogue(async (catalogue) => {
        findProduct(catalogue, productId)
        assertUniqueName(value, catalogue, productId)
        await saveOverride(productId, { kind: 'name', lang, value: value.trim() })
      })
    },

    /**
     * An explicit owner decision, so it reverses a matching rejection. Aliases
     * belong to products but rejections to variants: pass `variantId` to say
     * which. Without it, only a single-variant product's rejection is cleared.
     */
    addAlias(
      productId: string,
      lang: LangCode,
      text: string,
      variantId?: string,
    ): Promise<AliasResult> {
      return db.transaction('rw', [...catalogueStores, db.rejections], async () => {
        const product = findProduct(await loadCatalogue(), productId)
        if (variantId !== undefined) findVariant(product, variantId)
        const phrase = assertText(text)
        await saveOverride(productId, { kind: 'aliasAdd', lang, text: text.trim() })

        const onlyVariant = product.variants.length === 1 ? product.variants[0]?.id : undefined
        const target = variantId ?? onlyVariant
        const cleared =
          target !== undefined &&
          (await deactivateRejection(associationKey(phrase, productId, target)))

        const remaining = await db.rejections.where('phrase').equals(phrase).toArray()
        return {
          clearedVariantId: cleared ? target : null,
          stillRejectedVariantIds: product.variants
            .map((variant) => variant.id)
            .filter((id) =>
              remaining.some(
                (item) => item.active && item.productId === productId && item.variantId === id,
              ),
            ),
        }
      })
    },

    hideAlias(productId: string, lang: LangCode, text: string): Promise<void> {
      return changeCatalogue(async (catalogue) => {
        const product = findProduct(catalogue, productId)
        const normalized = assertText(text)
        // Names always match, so hiding one would silently do nothing.
        if (productNames(product).some((name) => normalizeText(name) === normalized)) {
          throw new CatalogueError('alias_is_name')
        }
        await saveOverride(productId, { kind: 'aliasHide', lang, text: text.trim() })
      })
    },

    /**
     * Call only after the owner has explicitly confirmed or chosen an item.
     * The phrase becomes an alias of every offered product that lacks it, so
     * learning it cannot hide the other choices next time.
     */
    recordSelection({ query, lang, chosen, offered }: SelectionInput): Promise<void> {
      return db.transaction('rw', [...catalogueStores, db.rejections], async () => {
        const phrase = assertText(query.phrase)
        const isChosen = (item: ItemRef) =>
          item.productId === chosen.productId && item.variantId === chosen.variantId
        if (!offered.some(isChosen)) throw new CatalogueError('choice_not_offered')

        const catalogue = await loadCatalogue()
        const products = new Map<string, Product>()
        for (const item of offered) {
          const product = findProduct(catalogue, item.productId)
          findVariant(product, item.variantId)
          products.set(product.id, product)
        }

        const key = associationKey(phrase, chosen.productId, chosen.variantId)
        // Choosing the item is a newer decision than any rejection of it.
        await deactivateRejection(key)
        const previous = await db.preferences.get(key)
        await db.preferences.put({
          key,
          phrase,
          productId: chosen.productId,
          variantId: chosen.variantId,
          count: (previous?.count ?? 0) + 1,
          lastSelectedAt: now(),
        })

        for (const product of products.values()) {
          if (matchesPhrase(product, phrase)) continue
          const change: OverrideChange = {
            kind: 'aliasAdd',
            lang,
            text: query.phrase.trim(),
            learned: true,
          }
          // An existing record is the owner's own decision (a hidden alias).
          // Only selecting the product may replace it.
          if (
            product.id !== chosen.productId &&
            (await db.ownerOverrides.get(overrideKey(product.id, change)))
          ) {
            continue
          }
          await saveOverride(product.id, change)
        }
      })
    },
  }
}

export type CatalogueRepository = ReturnType<typeof createRepository>
