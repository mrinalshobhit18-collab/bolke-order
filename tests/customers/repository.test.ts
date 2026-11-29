/** The on-device customer store, on an in-memory IndexedDB. Numbers are made up. */
import { describe, expect, it, vi } from 'vitest'
import { CatalogueDB } from '../../src/catalogue/db'
import { createCustomerRepository } from '../../src/customers/repository'
import { freshName } from '../catalogue/helpers'

function setupCustomers(name = freshName()) {
  const db = new CatalogueDB(name)
  let time = 1000
  const customers = createCustomerRepository(db, { now: () => ++time })
  return { db, customers }
}

const sharma = { name: 'Sharma ji', phone: '9000000001' }
const otherSharma = { name: 'Sharma', phone: '9000000002' }

const code = (value: string) => ({ name: 'CustomerError', code: value })

/** Two customers of one name, each with a pehchaan. */
async function twoSharmas() {
  const context = setupCustomers()
  await context.customers.save(sharma)
  await context.customers.save({
    ...otherSharma,
    pehchaan: 'Gandhi Nagar',
    others: [{ phone: '919000000001', pehchaan: 'Station Road' }],
  })
  return context
}

describe('saving a customer', () => {
  it('starts with no customers', async () => {
    expect(await setupCustomers().customers.list()).toEqual([])
  })

  it('stores the number as WhatsApp needs it, with the time', async () => {
    const { customers } = setupCustomers()

    await customers.save(sharma)

    expect(await customers.list()).toEqual([
      { phone: '919000000001', name: 'Sharma ji', pehchaan: null, lastUsed: 1001 },
    ])
  })

  it('tidies spaces and line breaks, and treats a blank pehchaan as none', async () => {
    const { customers } = setupCustomers()

    const saved = await customers.save({ ...sharma, name: '  Sharma\n  ji ', pehchaan: '  ' })

    expect(saved).toMatchObject({ name: 'Sharma ji', pehchaan: null })
  })

  it.each(['90000 00001', '09000000001', '+91 90000-00001', '919000000001'])(
    'treats %j as the same number',
    async (phone) => {
      const { customers } = setupCustomers()
      await customers.save(sharma)

      await expect(customers.save({ name: 'Verma', phone })).rejects.toMatchObject(
        code('phone_taken'),
      )

      expect(await customers.list()).toMatchObject([{ name: 'Sharma ji' }])
    },
  )

  it.each(['', '90000', '1234567890', 'abc'])('rejects the number %j', async (phone) => {
    const { customers } = setupCustomers()

    await expect(customers.save({ ...sharma, phone })).rejects.toMatchObject(
      code('invalid_phone'),
    )
    expect(await customers.list()).toEqual([])
  })

  it.each(['', '   ', '---'])('rejects the name %j', async (name) => {
    await expect(setupCustomers().customers.save({ ...sharma, name })).rejects.toMatchObject(
      code('blank_name'),
    )
  })

  it('keeps its records when the database is opened again', async () => {
    const { db, customers } = setupCustomers()
    await customers.save(sharma)
    db.close()

    const reopened = setupCustomers(db.name)

    expect(await reopened.customers.list()).toMatchObject([{ phone: '919000000001' }])
  })

  it('logs nothing', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(console, level),
    )
    const { customers } = await twoSharmas()
    await customers.list()
    await customers.markUsed('919000000001')

    expect(logs.flatMap((log) => log.mock.calls)).toEqual([])
    vi.restoreAllMocks()
  })
})

describe('two customers with one name', () => {
  it('saves both once each has a pehchaan', async () => {
    const { customers } = await twoSharmas()

    expect(await customers.list()).toMatchObject([
      { phone: '919000000002', pehchaan: 'Gandhi Nagar' },
      { phone: '919000000001', pehchaan: 'Station Road' },
    ])
  })

  it('does not change when the older one was last used', async () => {
    const { customers } = await twoSharmas()

    expect((await customers.list())[1]).toMatchObject({ lastUsed: 1001 })
  })

  it.each([
    ['no pehchaan at all', undefined, undefined],
    ['none for the new one', undefined, 'Station Road'],
    ['none for the saved one', 'Gandhi Nagar', undefined],
    ['a blank one for the saved one', 'Gandhi Nagar', ' - '],
  ])('writes nothing with %s', async (_, mine, theirs) => {
    const { customers } = setupCustomers()
    await customers.save(sharma)
    const before = await customers.list()

    await expect(
      customers.save({
        ...otherSharma,
        pehchaan: mine,
        others: theirs === undefined ? [] : [{ phone: '919000000001', pehchaan: theirs }],
      }),
    ).rejects.toMatchObject(code('needs_pehchaan'))

    expect(await customers.list()).toEqual(before)
  })

  it('refuses the same pehchaan twice, and writes nothing', async () => {
    const { customers } = setupCustomers()
    await customers.save(sharma)
    const before = await customers.list()

    await expect(
      customers.save({
        ...otherSharma,
        pehchaan: 'station road',
        others: [{ phone: '919000000001', pehchaan: 'Station  Road' }],
      }),
    ).rejects.toMatchObject(code('duplicate_pehchaan'))

    expect(await customers.list()).toEqual(before)
  })

  it('keeps a pehchaan that is already saved', async () => {
    const { customers } = await twoSharmas()

    await customers.save({
      name: 'sharma JI',
      phone: '9000000003',
      pehchaan: 'Bazaar',
      others: [{ phone: '919000000001', pehchaan: 'Changed' }],
    })

    expect((await customers.list()).map((item) => item.pehchaan)).toEqual([
      'Bazaar',
      'Gandhi Nagar',
      'Station Road',
    ])
  })

  it('fills in a pehchaan only for a customer of that name', async () => {
    const { customers } = setupCustomers()
    await customers.save({ name: 'Verma', phone: '9000000009' })

    await expect(
      customers.save({ ...sharma, others: [{ phone: '919000000009', pehchaan: 'Mandi' }] }),
    ).rejects.toMatchObject(code('unknown_customer'))

    expect(await customers.list()).toMatchObject([{ name: 'Verma', pehchaan: null }])
  })
})

describe('adding a missing pehchaan', () => {
  /** A clash that the save rule never allows, as odd stored data would be. */
  async function unlabelled() {
    const context = setupCustomers()
    await context.db.customers.bulkAdd([
      { phone: '919000000001', name: 'Sharma ji', pehchaan: null, lastUsed: 1 },
      { phone: '919000000002', name: 'Sharma ji', pehchaan: null, lastUsed: 2 },
    ])
    return context
  }

  it('fills in the whole group at once', async () => {
    const { customers } = await unlabelled()

    await customers.setPehchaans([
      { phone: '919000000001', pehchaan: ' Station Road ' },
      { phone: '919000000002', pehchaan: 'Gandhi Nagar' },
    ])

    expect((await customers.list()).map((item) => item.pehchaan)).toEqual([
      'Gandhi Nagar',
      'Station Road',
    ])
  })

  it('writes nothing if someone in the group would still have none', async () => {
    const { customers } = await unlabelled()

    await expect(
      customers.setPehchaans([{ phone: '919000000001', pehchaan: 'Station Road' }]),
    ).rejects.toMatchObject(code('needs_pehchaan'))

    expect((await customers.list()).map((item) => item.pehchaan)).toEqual([null, null])
  })

  it('rejects a number that is not saved', async () => {
    await expect(
      setupCustomers().customers.setPehchaans([{ phone: '919000000001', pehchaan: 'Mandi' }]),
    ).rejects.toMatchObject(code('unknown_customer'))
  })
})

describe('last use', () => {
  it('moves a used customer to the top of the list', async () => {
    const { customers } = setupCustomers()
    await customers.save(sharma)
    await customers.save({ name: 'Verma', phone: '9000000009' })

    await customers.markUsed('919000000001')

    expect(await customers.list()).toMatchObject([
      { name: 'Sharma ji', lastUsed: 1003 },
      { name: 'Verma', lastUsed: 1002 },
    ])
  })

  it('does not create a customer for an unsaved number', async () => {
    const { customers } = setupCustomers()

    await customers.markUsed('919000000001')

    expect(await customers.list()).toEqual([])
  })
})
