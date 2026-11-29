/**
 * The only way to read or change saved customers. Nothing here logs or uses the
 * network: names and numbers stay on this device.
 */
import { normalizeText } from '../catalogue/normalize'
import type { CatalogueDB } from '../catalogue/db'
import { readPhone } from '../parchi/whatsapp'
import { nameKey, sameName } from './match'
import type { Customer, PehchaanUpdate } from './types'

/** Codes, not messages: the UI translates them through src/i18n. */
export type CustomerErrorCode =
  | 'invalid_phone'
  | 'blank_name'
  | 'phone_taken'
  | 'needs_pehchaan'
  | 'duplicate_pehchaan'
  | 'unknown_customer'

export class CustomerError extends Error {
  readonly code: CustomerErrorCode

  constructor(code: CustomerErrorCode) {
    super(code)
    this.name = 'CustomerError'
    this.code = code
  }
}

export interface NewCustomerInput {
  name: string
  /** As typed. */
  phone: string
  pehchaan?: string | null
  /** Missing pehchaans of saved customers with the same name. */
  others?: readonly PehchaanUpdate[]
}

export interface CustomerRepositoryOptions {
  now?: () => number
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** null when nothing that can be told apart was typed. */
function cleanPehchaan(text: string | null | undefined): string | null {
  return text && normalizeText(text) !== '' ? oneLine(text) : null
}

/** Two or more people of one name need pehchaans that differ. */
function assertTellApart(group: readonly Customer[]): void {
  if (group.length < 2) return
  const seen = new Set<string>()
  for (const { pehchaan } of group) {
    if (pehchaan === null) throw new CustomerError('needs_pehchaan')
    const key = normalizeText(pehchaan)
    if (seen.has(key)) throw new CustomerError('duplicate_pehchaan')
    seen.add(key)
  }
}

/**
 * Gives a pehchaan to those who have none. A saved one is never replaced.
 * Returns everyone, and the records that changed.
 */
function fillPehchaans(
  customers: readonly Customer[],
  updates: readonly PehchaanUpdate[],
): { all: Customer[]; changed: Customer[] } {
  const all = [...customers]
  const changed: Customer[] = []
  for (const update of updates) {
    const index = all.findIndex((customer) => customer.phone === update.phone)
    const current = all[index]
    if (!current) throw new CustomerError('unknown_customer')
    const pehchaan = cleanPehchaan(update.pehchaan)
    if (current.pehchaan !== null || pehchaan === null) continue
    all[index] = { ...current, pehchaan }
    changed.push(all[index])
  }
  return { all, changed }
}

export function createCustomerRepository(
  db: CatalogueDB,
  options: CustomerRepositoryOptions = {},
) {
  const now = options.now ?? (() => Date.now())

  return {
    /** The most recently used first. */
    async list(): Promise<Customer[]> {
      const customers = await db.customers.toArray()
      return customers.sort((a, b) => b.lastUsed - a.lastUsed)
    },

    /** All of it is written, or none. A saved number is never overwritten. */
    save(input: NewCustomerInput): Promise<Customer> {
      return db.transaction('rw', db.customers, async () => {
        const phone = readPhone(input.phone)
        if (phone.kind !== 'valid') throw new CustomerError('invalid_phone')
        if (normalizeText(input.name) === '') throw new CustomerError('blank_name')
        const saved = await db.customers.toArray()
        if (saved.some((other) => other.phone === phone.number)) {
          throw new CustomerError('phone_taken')
        }

        const customer: Customer = {
          phone: phone.number,
          name: oneLine(input.name),
          pehchaan: cleanPehchaan(input.pehchaan),
          lastUsed: now(),
        }
        const clashing = sameName(saved, customer.name)
        const { all, changed } = fillPehchaans(clashing, input.others ?? [])
        assertTellApart([...all, customer])

        await db.customers.bulkPut(changed)
        await db.customers.add(customer)
        return customer
      })
    },

    /** For saved customers of one name who still lack a pehchaan. */
    setPehchaans(updates: readonly PehchaanUpdate[]): Promise<void> {
      return db.transaction('rw', db.customers, async () => {
        const { all, changed } = fillPehchaans(await db.customers.toArray(), updates)
        for (const key of new Set(changed.map((customer) => nameKey(customer.name)))) {
          assertTellApart(all.filter((customer) => nameKey(customer.name) === key))
        }
        await db.customers.bulkPut(changed)
      })
    },

    /** Does nothing for a number that is not saved. */
    async markUsed(phone: string): Promise<void> {
      await db.customers.update(phone, { lastUsed: now() })
    },
  }
}

export type CustomerRepository = ReturnType<typeof createCustomerRepository>
