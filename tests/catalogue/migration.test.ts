import { describe, expect, it } from 'vitest'
import { CatalogueDB, SCHEMA_V1 } from '../../src/catalogue/db'
import { createRepository } from '../../src/catalogue/repository'
import {
  V1_STORES,
  createVersion1Database,
  openAsVersion1,
  readStores,
} from './fixtures/v1-database'
import { TOTAL_2L, freshName, setup } from './helpers'

/** Not a real release. It stands in for a future schema change. */
class TestSchemaV3 extends CatalogueDB {
  constructor(name: string) {
    super(name)
    this.version(3).stores({ ownerProducts: 'id, createdAt' })
  }
}

const rejection = {
  reason: 'wrong_product' as const,
  match: {
    query: { phrase: 'safola', size: { value: 2, unit: 'l' as const } },
    spokenText: 'do litre safola',
    lang: 'hi' as const,
    addedBy: 'owner_confirmed' as const,
    ...TOTAL_2L,
  },
}

describe('upgrade from version 1', () => {
  it('leaves the released version 1 definition unchanged', () => {
    expect(SCHEMA_V1).toEqual(V1_STORES)
  })

  it('preserves every record and only adds an empty rejection store', async () => {
    const name = freshName()
    const before = await createVersion1Database(name)

    const upgraded = new CatalogueDB(name)
    await upgraded.open()

    expect(upgraded.verno).toBe(2)
    expect(await readStores(upgraded)).toEqual(before)
    expect(await upgraded.rejections.count()).toBe(0)
    upgraded.close()
  })

  it('preserves retired-product state and owner changes', async () => {
    const name = freshName()
    await createVersion1Database(name)
    const upgraded = new CatalogueDB(name)
    const repository = createRepository(upgraded)

    // Selected before being retired, so it stays. Lux was never chosen or changed.
    expect((await repository.getProduct('safola-gold'))?.variants).toHaveLength(3)
    expect(await repository.getProduct('lux-soap')).toBeUndefined()
    expect(await repository.getProduct('user-vim')).toMatchObject({ name: 'Vim bar' })
    expect(await repository.findByAlias({ phrase: 'meetha' })).toMatchObject({
      candidates: [{ pricePaise: 5200 }, { variantId: 'user-500g' }],
    })
    expect((await repository.findByAlias({ phrase: 'shakkar' })).status).toBe('none')
    upgraded.close()
  })
})

describe('later and older schemas', () => {
  it('keeps owner data and rejections through a future upgrade', async () => {
    const { db, repository } = await setup()
    await repository.addProduct({ name: 'Vim bar', lang: 'hi', pricePaise: 1000 })
    await repository.addAlias('sugar', 'hi', 'meetha')
    await repository.recordSelection({
      query: { phrase: 'safola' },
      lang: 'hi',
      chosen: TOTAL_2L,
      offered: [TOTAL_2L],
    })
    await repository.recordRemoval(rejection)
    const read = async (database: CatalogueDB) => [
      await database.seedProducts.toArray(),
      await database.ownerProducts.toArray(),
      await database.ownerOverrides.toArray(),
      await database.preferences.toArray(),
      await database.rejections.toArray(),
      await database.meta.toArray(),
    ]
    const before = await read(db)
    db.close()

    const upgraded = new TestSchemaV3(db.name)
    await upgraded.open()

    expect(upgraded.verno).toBe(3)
    expect(before.every((rows) => rows.length > 0)).toBe(true)
    expect(await read(upgraded)).toEqual(before)
    upgraded.close()
  })

  it('loses no data when the version 1 schema opens an upgraded database', async () => {
    const { db, repository } = await setup()
    await repository.recordRemoval(rejection)
    const before = await db.rejections.toArray()
    db.close()

    const older = openAsVersion1(db.name)
    await older.table('meta').put({ key: 'olderWrite', value: 1 })
    older.close()
    const current = new CatalogueDB(db.name)

    expect(await current.rejections.toArray()).toEqual(before)
    expect(await current.meta.get('olderWrite')).toMatchObject({ value: 1 })
    current.close()
  })
})
