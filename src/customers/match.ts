/** Finding saved customers by name. Pure and on-device. */
import { normalizeText } from '../catalogue/normalize'
import type { Customer } from './types'

const TITLES = new Set(['ji', 'जी'])

/**
 * "Sharma" and "Sharma ji" are one name. Only for comparing: it is never
 * stored, so the rule can change without a migration.
 */
export function nameKey(name: string): string {
  const words = normalizeText(name).split(' ')
  if (words.length > 1 && TITLES.has(words.at(-1)!)) words.pop()
  return words.join(' ')
}

/** Everyone saved under this name. */
export function sameName(customers: readonly Customer[], name: string): Customer[] {
  const key = nameKey(name)
  return key === '' ? [] : customers.filter((customer) => nameKey(customer.name) === key)
}

const DIGITS = /^\d{4,}$/

/**
 * Each word must start a word of the name or pehchaan, as they were saved.
 * Four or more digits also match inside the number. The order is kept.
 */
export function searchCustomers(customers: readonly Customer[], query: string): Customer[] {
  const typed = normalizeText(query).split(' ').filter(Boolean)
  // A title would hide the people of this name who were saved without it.
  const untitled = typed.filter((word) => !TITLES.has(word))
  const wanted = untitled.length > 0 ? untitled : typed
  if (wanted.length === 0) return []

  return customers.filter(({ name, pehchaan, phone }) => {
    const words = normalizeText(`${name} ${pehchaan ?? ''}`).split(' ')
    // Without the country code, which every number has.
    const local = phone.slice(2)
    return wanted.every(
      (part) =>
        words.some((word) => word.startsWith(part)) || (DIGITS.test(part) && local.includes(part)),
    )
  })
}
