/**
 * The parchi on paper. It is hidden on screen and sits beside the app, so that
 * the print rules in App.css can print it and nothing else.
 */
import { createPortal } from 'react-dom'
import { SHOP_NAME } from '../config'
import { formatDateTime, formatPrice, t } from '../i18n'
import type { Parchi } from '../parchi/parchi'

export function PrintSheet({ parchi }: { parchi: Parchi }) {
  return createPortal(
    <div className="print-sheet">
      <h1>{SHOP_NAME}</h1>
      <p className="print-date">{formatDateTime(parchi.issuedAt)}</p>
      {parchi.customerName !== null && (
        <p className="print-customer">{t('parchi.for', { name: parchi.customerName })}</p>
      )}
      <ol>
        {parchi.items.map((item, index) => (
          <li key={item.id}>
            <p className="print-name">
              {t('parchi.itemName', { number: index + 1, name: item.name })}
            </p>
            <p className="print-amount">
              <span className="print-quantity">{item.quantity}</span>
              <span className="print-price">{formatPrice(item.amountPaise)}</span>
            </p>
          </li>
        ))}
      </ol>
      <p className="print-total">
        {t('parchi.total', { total: formatPrice(parchi.totalPaise) })}
      </p>
      <p className="print-footer">{t('parchi.footer')}</p>
    </div>,
    document.body,
  )
}
