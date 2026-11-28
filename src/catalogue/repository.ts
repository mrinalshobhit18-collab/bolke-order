import type { LangCode } from '../shared/languages'
import type { CatalogueDB } from './db'
import { findCandidates, matchesPhrase, preferenceKey } from './lookup'
import { mergeCatalogue } from './merge'
import { normalizeText } from './normalize'
import type {
  ItemRef,
  LookupQuery,
  LookupResult,
  OverrideChange,
  OwnerOverride,
  OwnerProduct,
  Product,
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

    /** Read-only: it never saves a preference or an alias. */
    findByAlias(query: LookupQuery): Promise<LookupResult> {
      return db.transaction('r', catalogueStores, async () => {
        const catalogue = await loadCatalogue()
        const preferences = await db.preferences
          .where('phrase')
          .equals(normalizeText(query.phrase))
          .toArray()
        return findCandidates(catalogue, preferences, query)
      })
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

    addAlias(productId: string, lang: LangCode, text: string): Promise<void> {
      return changeCatalogue(async (catalogue) => {
        findProduct(catalogue, productId)
        assertText(text)
        await saveOverride(productId, { kind: 'aliasAdd', lang, text: text.trim() })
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
      return db.transaction('rw', catalogueStores, async () => {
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

        const key = preferenceKey(phrase, chosen.productId, chosen.variantId)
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
