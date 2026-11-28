import { describe, expect, it } from 'vitest'
import { CatalogueDB } from '../../src/catalogue/db'
import { createRepository } from '../../src/catalogue/repository'
import { GOLD_2L, setup } from './helpers'

describe('repository', () => {
  it('keeps every kind of owner data after reopening', async () => {
    const { db, repository } = await setup()
    const vim = await repository.addProduct({ name: 'Vim bar', lang: 'hi', pricePaise: 1000 })
    await repository.addVariant('sugar', { packSize: 500, unit: 'g', pricePaise: 2500 })
    await repository.setPrice('sugar', 'sugar--1kg', 5200)
    await repository.correctName('sugar', null, 'White Sugar')
    await repository.addAlias('sugar', 'hi', 'meetha')
    await repository.hideAlias('sugar', 'hi', 'shakkar')
    await repository.recordSelection({
      query: { phrase: 'safola' },
      lang: 'hi',
      chosen: GOLD_2L,
      offered: [GOLD_2L],
    })
    const before = await repository.getCatalogue()
    db.close()

    const reopenedDb = new CatalogueDB(db.name)
    const reopened = createRepository(reopenedDb)

    expect(await reopened.getCatalogue()).toEqual(before)
    expect(await reopened.getProduct(vim.id)).toMatchObject({ name: 'Vim bar' })
    expect(await reopened.getProduct('sugar')).toMatchObject({ name: 'White Sugar' })
    expect((await reopened.findByAlias({ phrase: 'meetha' })).status).toBe('needs_choice')
    expect((await reopened.findByAlias({ phrase: 'shakkar' })).status).toBe('none')
    expect(await reopenedDb.preferences.count()).toBe(1)
  })

  it('finds a new owner product by its name with the default size', async () => {
    const { repository } = await setup()
    await repository.addProduct({ name: 'Vim bar', lang: 'hi', pricePaise: 1000 })

    expect(await repository.findByAlias({ phrase: 'vim bar' })).toMatchObject({
      status: 'unique',
      match: { packSize: 1, unit: 'piece', saleType: 'pack', pricePaise: 1000 },
    })
  })

  it('restores the current default price when the owner price is removed', async () => {
    const { repository } = await setup()
    await repository.setPrice('sugar', 'sugar--1kg', 5200)
    await repository.resetPrice('sugar', 'sugar--1kg')

    expect(await repository.getProduct('sugar')).toMatchObject({
      variants: [{ pricePaise: 4500 }],
    })
  })

  it('keeps both of two aliases added together', async () => {
    const { repository } = await setup()
    await Promise.all([
      repository.addAlias('sugar', 'hi', 'meetha'),
      repository.addAlias('sugar', 'hi', 'safed dana'),
    ])

    expect((await repository.findByAlias({ phrase: 'meetha' })).status).toBe('unique')
    expect((await repository.findByAlias({ phrase: 'safed dana' })).status).toBe('unique')
  })

  it('stores a repeated alias once, and lets the latest decision win', async () => {
    const { db, repository } = await setup()
    await repository.addAlias('sugar', 'hi', 'meetha')
    await repository.addAlias('sugar', 'en', ' Meetha ')
    expect(await db.ownerOverrides.count()).toBe(1)

    await repository.hideAlias('sugar', 'hi', 'meetha')
    expect((await repository.findByAlias({ phrase: 'meetha' })).status).toBe('none')
    expect(await db.ownerOverrides.count()).toBe(1)
  })

  it('rejects unknown IDs without writing', async () => {
    const { db, repository } = await setup()
    expect(await repository.getProduct('gone')).toBeUndefined()
    await expect(repository.addAlias('gone', 'hi', 'x')).rejects.toMatchObject({
      code: 'unknown_product',
    })
    await expect(repository.setPrice('sugar', 'gone', 100)).rejects.toMatchObject({
      code: 'unknown_variant',
    })
    expect(await db.ownerOverrides.count()).toBe(0)
  })
})
