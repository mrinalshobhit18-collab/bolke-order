/**
 * Offers to save a new number. Nothing is saved until the owner taps Save, and
 * it never stands in the way of sending. Give it the number as its key.
 */
import { useState } from 'react'
import { sameName } from '../customers/match'
import type { CustomerRepository } from '../customers/repository'
import type { Customer } from '../customers/types'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import { pehchaanUpdates, saveFailure } from './customerForms'
import { MissingPehchaans, PehchaanField } from './PehchaanField'

interface Props {
  /** A valid number that nobody is saved under. */
  phone: string
  saved: readonly Customer[]
  customers: CustomerRepository
  reload: () => Promise<void>
}

export function SaveCustomer({ phone, saved, customers, reload }: Props) {
  const [asked, setAsked] = useState(false)
  const [name, setName] = useState('')
  const [pehchaan, setPehchaan] = useState('')
  const [theirs, setTheirs] = useState<Record<string, string>>({})
  const [error, setError] = useState<MessageKey | null>(null)
  const [saving, setSaving] = useState(false)

  const clashing = sameName(saved, name)
  const missing = clashing.filter((customer) => customer.pehchaan === null)

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await customers.save({ name, phone, pehchaan, others: pehchaanUpdates(missing, theirs) })
      // The number is now saved, so this form goes away.
      await reload()
    } catch (failure) {
      const { message, changed } = saveFailure(failure)
      setError(message)
      if (changed) await reload()
    }
    setSaving(false)
  }

  if (!asked) {
    return (
      <button type="button" className="wide" onClick={() => setAsked(true)}>
        {t('customer.offer')}
      </button>
    )
  }

  return (
    <form
      className="customer-fields"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <label>
        {t('customer.name')}
        <input
          type="text"
          autoComplete="off"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {clashing[0] && (
        <p className="customer-question">{t('customer.clash', { name: clashing[0].name })}</p>
      )}
      <PehchaanField
        label={t(clashing.length > 0 ? 'customer.pehchaanNew' : 'customer.pehchaanOptional')}
        value={pehchaan}
        onChange={setPehchaan}
      />
      <MissingPehchaans customers={missing} values={theirs} onChange={setTheirs} />
      {error && <p role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="submit" className="primary" disabled={saving}>
          {t('customer.save')}
        </button>
        <button type="button" onClick={() => setAsked(false)}>
          {t('customer.cancel')}
        </button>
      </div>
    </form>
  )
}
