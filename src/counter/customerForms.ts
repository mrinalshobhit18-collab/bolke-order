/** What the two customer forms share. */
import { CustomerError } from '../customers/repository'
import type { Customer } from '../customers/types'
import { t } from '../i18n'

export const pehchaanUpdates = (
  customers: readonly Customer[],
  values: Record<string, string>,
) => customers.map(({ phone }) => ({ phone, pehchaan: values[phone] ?? '' }))

/** The message for a failed write, and whether the saved list may have changed. */
export function saveFailure(error: unknown): { message: string; changed: boolean } {
  if (!(error instanceof CustomerError)) {
    return { message: t('customer.saveFailed'), changed: false }
  }
  return {
    message: t(`customer.error.${error.code}`),
    changed: ['phone_taken', 'needs_pehchaan', 'unknown_customer'].includes(error.code),
  }
}
