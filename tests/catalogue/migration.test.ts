import { describe, expect, it } from 'vitest'
import { CatalogueDB } from '../../src/catalogue/db'
import { GOLD_2L, setup } from './helpers'

/** Not a real release. It stands in for a future schema change. */
class TestSchemaV2 extends CatalogueDB {
  constructor(name: string) {
    super(name)
    this.version(2).stores({ ownerProducts: 'id, createdAt' })
  }
}

describe('schema upgrade', () => {
  it('preserves every owner record', async () => {
    const { db, repository } = await setup()
    await repository.addProduct({ name: 'Vim bar', lang: 'hi', pricePaise: 1000 })
    await repository.addAlias('sugar', 'hi', 'meetha')
    await repository.recordSelection({
      query: { phrase: 'safola' },
      lang: 'hi',
      chosen: GOLD_2L,
      offered: [GOLD_2L],
    })
    const read = async (database: CatalogueDB) => [
      await database.ownerProducts.toArray(),
      await database.ownerOverrides.toArray(),
      await database.preferences.toArray(),
    ]
    const before = await read(db)
    db.close()

    const upgraded = new TestSchemaV2(db.name)
    await upgraded.open()

    expect(upgraded.verno).toBe(2)
    expect(await read(upgraded)).toEqual(before)
    upgraded.close()
  })
})
