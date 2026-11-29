/** A green card: a line of the order. */
import { REMOVAL_REASONS } from '../catalogue/types'
import { formatPrice, formatQuantity, packSizeOf, t } from '../i18n'
import { isLargeQuantity, lineTotalPaise } from '../order/pricing'
import type { AcceptedLine } from '../order/types'
import { QuantityEditor } from './QuantityEditor'
import type { Counter } from './useCounter'

interface Props {
  counter: Counter
  tabId: string
  line: AcceptedLine
}

export function AcceptedCard({ counter, tabId, line }: Props) {
  const { candidate, quantity, panel, saving } = line
  const show = (next: AcceptedLine['panel'], entry: AcceptedLine['entry'] = null) =>
    counter.replace(tabId, { ...line, panel: next, entry })

  const current =
    quantity.kind === 'packs'
      ? { value: String(quantity.count), unit: candidate.unit }
      : { value: String(quantity.size.value), unit: quantity.size.unit }

  return (
    <>
      <div className="line-amount">
        <strong className="line-quantity">{formatQuantity(candidate, quantity)}</strong>
        <strong>{formatPrice(lineTotalPaise(candidate, quantity))}</strong>
      </div>
      <p className="hint">
        {t('card.rate', {
          price: formatPrice(candidate.pricePaise),
          size: packSizeOf(candidate),
        })}
      </p>
      {isLargeQuantity(candidate, quantity) && <p className="large">{t('quantity.large')}</p>}

      {panel === 'none' && (
        <div className="actions">
          <button type="button" onClick={() => show('quantity', current)}>
            {t('card.changeQuantity')}
          </button>
          <button type="button" onClick={() => show('removal')}>
            {t('card.remove')}
          </button>
        </div>
      )}

      {panel === 'quantity' && (
        <QuantityEditor
          candidate={candidate}
          entry={line.entry}
          disabled={saving}
          onChange={(entry) => counter.replace(tabId, { ...line, entry })}
          // The provenance records how the product was matched, so it is kept.
          onConfirm={(next) =>
            counter.replace(tabId, { ...line, quantity: next, panel: 'none', entry: null })
          }
          onCancel={() => show('none')}
        />
      )}

      {panel === 'removal' && (
        <div className="question">
          <p>{t('removal.question')}</p>
          <div className="choices">
            {REMOVAL_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                className="choice"
                disabled={saving}
                onClick={() => void counter.remove(tabId, line, reason)}
              >
                {t(`removal.${reason}`)}
              </button>
            ))}
            <button type="button" disabled={saving} onClick={() => show('none')}>
              {t('removal.cancel')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
