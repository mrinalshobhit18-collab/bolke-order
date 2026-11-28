/**
 * A frozen copy of the version 1 database, as created by the Milestone 1 code.
 * The schema is written out on purpose and must not import from src/catalogue/db:
 * the upgrade test has to start from what version 1 really was. Never edit it.
 */
import { Dexie } from 'dexie'
import { SEED_PRODUCTS } from '../../../src/catalogue/seed/products'

export const V1_STORES = {
  seedProducts: 'id',
  ownerProducts: 'id',
  ownerOverrides: 'key, productId',
  preferences: 'key, phrase',
  meta: 'key',
}

export function openAsVersion1(name: string): Dexie {
  const database = new Dexie(name)
  database.version(1).stores(V1_STORES)
  return database
}

const sugarVariant = { id: 'user-500g', packSize: 500, unit: 'g', saleType: 'pack', pricePaise: 2500 }

/** Records of every kind. Safola Gold and Lux have been retired by a default update. */
const RECORDS: Record<keyof typeof V1_STORES, object[]> = {
  seedProducts: SEED_PRODUCTS.map((product) =>
    product.id === 'safola-gold' || product.id === 'lux-soap'
      ? { ...product, retired: true }
      : product,
  ),
  ownerProducts: [
    {
      id: 'user-vim',
      brand: null,
      line: null,
      name: 'Vim bar',
      localNames: { hi: 'Vim bar' },
      aliases: { hi: ['Vim bar'] },
      variants: [
        { id: 'user-vim-1', packSize: 1, unit: 'piece', saleType: 'pack', pricePaise: 1000 },
      ],
      createdAt: 10,
      updatedAt: 10,
    },
  ],
  ownerOverrides: [
    {
      key: '["variant","sugar","user-500g"]',
      productId: 'sugar',
      updatedAt: 11,
      kind: 'variantAdd',
      variant: sugarVariant,
    },
    {
      key: '["price","sugar","sugar--1kg"]',
      productId: 'sugar',
      updatedAt: 12,
      kind: 'price',
      variantId: 'sugar--1kg',
      pricePaise: 5200,
    },
    {
      key: '["name","sugar","hi"]',
      productId: 'sugar',
      updatedAt: 13,
      kind: 'name',
      lang: 'hi',
      value: 'safed chini',
    },
    {
      key: '["alias","sugar","meetha"]',
      productId: 'sugar',
      updatedAt: 14,
      kind: 'aliasAdd',
      lang: 'hi',
      text: 'meetha',
    },
    {
      key: '["alias","sugar","shakkar"]',
      productId: 'sugar',
      updatedAt: 15,
      kind: 'aliasHide',
      lang: 'hi',
      text: 'shakkar',
    },
    {
      key: '["alias","safola-total","dil wala tel"]',
      productId: 'safola-total',
      updatedAt: 16,
      kind: 'aliasAdd',
      lang: 'hi',
      text: 'dil wala tel',
      learned: true,
    },
  ],
  preferences: [
    {
      key: '["safola","safola-gold","safola-gold--2l"]',
      phrase: 'safola',
      productId: 'safola-gold',
      variantId: 'safola-gold--2l',
      count: 3,
      lastSelectedAt: 17,
    },
  ],
  meta: [{ key: 'seedVersion', value: 2 }],
}

export async function readStores(database: Dexie): Promise<Record<string, unknown[]>> {
  const result: Record<string, unknown[]> = {}
  for (const name of Object.keys(V1_STORES)) {
    result[name] = await database.table(name).toArray()
  }
  return result
}

export async function createVersion1Database(name: string): Promise<Record<string, unknown[]>> {
  const database = openAsVersion1(name)
  for (const [store, records] of Object.entries(RECORDS)) {
    await database.table(store).bulkAdd(structuredClone(records))
  }
  const snapshot = await readStores(database)
  database.close()
  return snapshot
}
