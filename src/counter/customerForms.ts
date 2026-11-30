/** What the two customer forms share. */
import { CustomerError } from '../customers/repository'
import type { Customer } from '../customers/types'
import type { MessageKey } from '../i18n'

export const pehchaanUpdates = (
  customers: readonly Customer[],
  values: Record<string, string>,
) => customers.map(({ phone }) => ({ phone, pehchaan: values[phone] ?? '' }))

/**
 * The message for a failed write, and whether the saved list may have changed.
 * A key, not text: what stays on screen must follow the screen language.
 */
export function saveFailure(error: unknown): { message: MessageKey; changed: boolean } {
  if (!(error instanceof CustomerError)) {
    return { message: 'customer.saveFailed', changed: false }
  }
  return {
    message: `customer.error.${error.code}`,
    changed: ['phone_taken', 'needs_pehchaan', 'unknown_customer'].includes(error.code),
  }
}
