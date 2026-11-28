import { describe, expect, it } from 'vitest'
import { setup } from './helpers'

describe('validation of owner input', () => {
  it('rejects blank names and aliases', async () => {
    const { db, repository } = await setup()
    for (const name of ['', '  ', '--?']) {
      await expect(
        repository.addProduct({ name, lang: 'hi', pricePaise: 1000 }),
      ).rejects.toMatchObject({ code: 'blank_text' })
    }
    await expect(repository.addAlias('sugar', 'hi', ' - ')).rejects.toMatchObject({
      code: 'blank_text',
    })
    expect(await db.ownerProducts.count()).toBe(0)
    expect(await db.ownerOverrides.count()).toBe(0)
  })

  it('rejects invalid prices', async () => {
    const { db, repository } = await setup()
    for (const pricePaise of [0, -100, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(
        repository.addProduct({ name: 'Vim bar', lang: 'hi', pricePaise }),
      ).rejects.toMatchObject({ code: 'invalid_price' })
      await expect(repository.setPrice('sugar', 'sugar--1kg', pricePaise)).rejects.toMatchObject({
        code: 'invalid_price',
      })
    }
    expect(await db.ownerProducts.count()).toBe(0)
    expect(await db.ownerOverrides.count()).toBe(0)
  })

  it('rejects invalid pack sizes', async () => {
    const { repository } = await setup()
    for (const packSize of [0, -1, Number.NaN]) {
      await expect(
        repository.addProduct({ name: 'Vim bar', lang: 'hi', pricePaise: 1000, packSize }),
      ).rejects.toMatchObject({ code: 'invalid_size' })
    }
  })

  it('rejects a duplicate product name', async () => {
    const { repository } = await setup()
    await expect(
      repository.addProduct({ name: 'safola GOLD', lang: 'en', pricePaise: 1000 }),
    ).rejects.toMatchObject({ code: 'duplicate_name' })
    await expect(repository.correctName('safola-total', 'en', 'Safola Gold')).rejects.toMatchObject(
      { code: 'duplicate_name' },
    )
  })

  it('rejects a duplicate size within a product, in any unit', async () => {
    const { repository } = await setup()
    await expect(
      repository.addVariant('safola-gold', { packSize: 2000, unit: 'ml', pricePaise: 40000 }),
    ).rejects.toMatchObject({ code: 'duplicate_size' })
  })

  it('refuses to hide a product name', async () => {
    const { repository } = await setup()
    await expect(repository.hideAlias('safola-gold', 'en', 'Safola Gold')).rejects.toMatchObject({
      code: 'alias_is_name',
    })
  })
})
