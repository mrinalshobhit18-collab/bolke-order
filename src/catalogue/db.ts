import { Dexie, type Table } from 'dexie'
import type { Customer } from '../customers/types'
import type { OwnerOverride, OwnerProduct, Preference, Rejection, SeedProduct } from './types'

export interface MetaRecord {
  key: string
  value: number
}

export const DB_NAME = 'bolke-order'

/**
 * Released schema. Never edit it: add a new `version(n)` block instead.
 * Upgrades may transform owner records but must never clear or drop owner stores.
 */
export const SCHEMA_V1 = {
  seedProducts: 'id',
  ownerProducts: 'id',
  ownerOverrides: 'key, productId',
  preferences: 'key, phrase',
  meta: 'key',
}

/** Adds negative feedback. Dexie keeps the version 1 stores as they are. */
export const SCHEMA_V2 = {
  rejections: 'key, phrase',
}

/** Adds saved customers. The phone number is the unique ID. */
export const SCHEMA_V3 = {
  customers: 'phone',
}

export class CatalogueDB extends Dexie {
  declare seedProducts: Table<SeedProduct, string>
  declare ownerProducts: Table<OwnerProduct, string>
  declare ownerOverrides: Table<OwnerOverride, string>
  declare preferences: Table<Preference, string>
  declare meta: Table<MetaRecord, string>
  declare rejections: Table<Rejection, string>
  declare customers: Table<Customer, string>

  constructor(name: string = DB_NAME) {
    super(name)
    this.version(1).stores(SCHEMA_V1)
    this.version(2).stores(SCHEMA_V2)
    this.version(3).stores(SCHEMA_V3)
  }
}
