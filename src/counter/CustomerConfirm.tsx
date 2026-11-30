/**
 * Who the parchi is going to, shown above Open WhatsApp. Give it the number as
 * its key.
 */
import { useState } from 'react'
import type { CustomerRepository } from '../customers/repository'
import type { Customer } from '../customers/types'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import { pehchaanUpdates, saveFailure } from './customerForms'
import { MissingPehchaans } from './PehchaanField'

interface Props {
  customer: Customer
  /** Saved under the same name with no pehchaan. Sending waits for these. */
  unlabelled: readonly Customer[]
  customers: CustomerRepository
  reload: () => Promise<void>
}

export function CustomerConfirm({ customer, unlabelled, customers, reload }: Props) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState<MessageKey | null>(null)
  const [saving, setSaving] = useState(false)
  const { name, pehchaan } = customer

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await customers.setPehchaans(pehchaanUpdates(unlabelled, values))
      await reload()
    } catch (failure) {
      const { message, changed } = saveFailure(failure)
      setError(message)
      if (changed) await reload()
    }
    setSaving(false)
  }

  return (
    <>
      <p className="send-to" data-testid="send-to">
        {pehchaan === null
          ? t('customer.confirm', { name })
          : t('customer.confirmWithPehchaan', { name, pehchaan })}
      </p>
      {unlabelled.length > 0 && (
        <form
          className="customer-fields"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <p className="customer-question">{t('customer.unlabelled', { name })}</p>
          <MissingPehchaans customers={unlabelled} values={values} onChange={setValues} />
          {error && <p role="alert">{t(error)}</p>}
          <button type="submit" className="primary" disabled={saving}>
            {t('customer.savePehchaan')}
          </button>
        </form>
      )}
    </>
  )
}
