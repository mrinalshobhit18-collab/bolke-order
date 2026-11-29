/** The pehchaan inputs of the two customer forms. */
import type { Customer } from '../customers/types'
import { t } from '../i18n'

export function PehchaanField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label>
      {label}
      <input
        type="text"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

/** A pehchaan for each saved customer who has none. `values` is by number. */
export function MissingPehchaans({
  customers,
  values,
  onChange,
}: {
  customers: readonly Customer[]
  values: Record<string, string>
  onChange: (values: Record<string, string>) => void
}) {
  return customers.map(({ phone, name }) => (
    <PehchaanField
      key={phone}
      label={t('customer.pehchaanFor', { name, digits: phone.slice(-4) })}
      value={values[phone] ?? ''}
      onChange={(value) => onChange({ ...values, [phone]: value })}
    />
  ))
}
