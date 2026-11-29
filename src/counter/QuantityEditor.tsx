/** What is typed is kept on the line, so that it survives a change of tab. */
import type { Candidate } from '../catalogue/types'
import { packSizeOf, t, unitName } from '../i18n'
import { readEntry, unitChoices } from '../order/lines'
import type { LineQuantity, QuantityEntry } from '../order/types'

interface Props {
  candidate: Candidate
  /** null until the owner types: nothing is filled in for them. */
  entry: QuantityEntry | null
  disabled: boolean
  onChange: (entry: QuantityEntry) => void
  onConfirm: (quantity: LineQuantity) => void
  onCancel?: () => void
}

export function QuantityEditor(props: Props) {
  const { candidate, disabled, onChange, onConfirm, onCancel } = props
  const entry = props.entry ?? { value: '', unit: candidate.unit }
  const quantity = readEntry(candidate, entry)
  const packs = candidate.saleType === 'pack'
  const units = packs ? [] : unitChoices(candidate)

  return (
    <form
      className="quantity-editor"
      onSubmit={(event) => {
        event.preventDefault()
        if (quantity && !disabled) onConfirm(quantity)
      }}
    >
      <div className="order-row">
        <input
          type="text"
          inputMode={packs ? 'numeric' : 'decimal'}
          autoComplete="off"
          aria-label={packs ? t('quantity.packs') : t('quantity.amount')}
          placeholder={packs ? t('quantity.packs') : t('quantity.amount')}
          disabled={disabled}
          value={entry.value}
          onChange={(event) => onChange({ ...entry, value: event.target.value })}
        />
        {units.length > 1 && (
          <select
            aria-label={t('quantity.unit')}
            disabled={disabled}
            value={entry.unit}
            onChange={(event) => {
              const unit = units.find((item) => item === event.target.value)
              if (unit) onChange({ ...entry, unit })
            }}
          >
            {units.map((unit) => (
              <option key={unit} value={unit}>
                {unitName(unit)}
              </option>
            ))}
          </select>
        )}
        {units.length === 1 && <span className="fixed-unit">{unitName(candidate.unit)}</span>}
      </div>
      {packs && <p className="hint">{t('quantity.packSize', { size: packSizeOf(candidate) })}</p>}
      {entry.value.trim() !== '' && !quantity && <p className="hint">{t('quantity.invalid')}</p>}
      <div className="actions">
        <button type="submit" className="primary" disabled={disabled || !quantity}>
          {t('quantity.confirm')}
        </button>
        {onCancel && (
          <button type="button" disabled={disabled} onClick={onCancel}>
            {t('quantity.cancel')}
          </button>
        )}
      </div>
    </form>
  )
}
