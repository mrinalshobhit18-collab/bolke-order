import { productName, t } from '../i18n'
import type { MessageKey } from '../i18n'
import type { Line } from '../order/types'
import { AcceptedCard } from './AcceptedCard'
import { PendingCard } from './PendingCard'
import type { Counter } from './useCounter'

/** The status is written out as well, so that it does not rely on colour. */
const STATUS: Record<Line['status'], MessageKey> = {
  accepted: 'card.ready',
  pending: 'card.waiting',
  unmatched: 'card.unmatched',
}

export function LineCard({ counter, tabId, line }: { counter: Counter; tabId: string; line: Line }) {
  const name =
    line.status === 'accepted' ? productName(line.candidate) : line.resolved.item.phrase

  const packed = line.status === 'accepted' && line.packed

  return (
    <li
      className={`card ${line.status}${packed ? ' packed' : ''}`}
      data-status={line.status}
      aria-label={name}
    >
      <div className="card-head">
        <h2>{name}</h2>
        <span className="status">{t(packed ? 'card.packed' : STATUS[line.status])}</span>
      </div>
      {line.status !== 'accepted' && (
        <p className="hint">{t('card.heard', { text: line.resolved.item.spokenText })}</p>
      )}

      {line.status === 'accepted' ? (
        <AcceptedCard counter={counter} tabId={tabId} line={line} />
      ) : (
        <>
          {line.status === 'pending' && (
            <PendingCard counter={counter} tabId={tabId} line={line} />
          )}
          {/* Not part of the order, so there is no reason to ask for or record. */}
          <div className="actions">
            <button
              type="button"
              disabled={line.status === 'pending' && line.saving}
              onClick={() =>
                counter.dispatch({ type: 'line_removed', tabId, lineId: line.id })
              }
            >
              {t('card.remove')}
            </button>
          </div>
        </>
      )}
    </li>
  )
}
