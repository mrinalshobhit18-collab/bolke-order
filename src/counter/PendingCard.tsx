/** A yellow card: first which product, then how much. */
import type { Candidate } from '../catalogue/types'
import { formatPrice, formatQuantity, packSizeOf, productName, t } from '../i18n'
import { asksProduct, needsOwnerQuantity, offeredCandidates } from '../order/lines'
import type { PendingLine } from '../order/types'
import { quantityFor } from '../parser/resolve'
import { QuantityEditor } from './QuantityEditor'
import type { Counter } from './useCounter'

interface Props {
  counter: Counter
  tabId: string
  line: PendingLine
}

const isSame = (a: Candidate, b: Candidate) =>
  a.productId === b.productId && a.variantId === b.variantId

function Choices({ counter, tabId, line }: Props) {
  const { lookup } = line.resolved
  const offered = offeredCandidates(lookup)
  const suggested =
    lookup.status === 'needs_confirmation' && lookup.reason === 'preference'
      ? lookup.suggested
      : null
  const [only, ...others] = offered

  return (
    <div className="question">
      <p>
        {only && others.length === 0
          ? t('choice.isIt', { name: productName(only) })
          : t('choice.which')}
      </p>
      <div className="choices">
        {offered.map((candidate) => (
          <button
            key={`${candidate.productId}/${candidate.variantId}`}
            type="button"
            className={suggested && isSame(suggested, candidate) ? 'choice suggested' : 'choice'}
            aria-pressed={
              line.picked ? isSame(line.picked.candidate, candidate) : false
            }
            disabled={line.saving}
            onClick={() => void counter.pick(tabId, line, candidate)}
          >
            <span>
              {t('choice.label', {
                name: productName(candidate),
                size: packSizeOf(candidate),
                price: formatPrice(candidate.pricePaise),
              })}
            </span>
            {suggested && isSame(suggested, candidate) && <small>{t('choice.suggested')}</small>}
            {candidate.rejected && <small>{t('choice.rejected')}</small>}
          </button>
        ))}
      </div>
    </div>
  )
}

/** What is still needed about the quantity, once the product is known. */
function Quantity({ counter, tabId, line, candidate }: Props & { candidate: Candidate }) {
  const { resolved } = line
  const mustEnter = needsOwnerQuantity(resolved, candidate)

  if (!mustEnter && !line.editing) {
    const read = quantityFor(candidate, resolved.item)
    if (!resolved.confirmReasons.includes('unusual_quantity') || read.kind === 'unclear') {
      return null
    }
    const quantity = formatQuantity(candidate, read)
    return (
      <div className="question">
        <p>{t('quantity.unusual', { quantity })}</p>
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={line.saving}
            onClick={() => void counter.answer(tabId, line, { unusualConfirmed: true })}
          >
            {t('quantity.unusualYes', { quantity })}
          </button>
          <button
            type="button"
            disabled={line.saving}
            onClick={() => counter.replace(tabId, { ...line, editing: true })}
          >
            {t('quantity.unusualChange')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="question">
      <p>
        {t('quantity.question')} <strong>{productName(candidate)}</strong>
      </p>
      <QuantityEditor
        candidate={candidate}
        entry={line.entry}
        disabled={line.saving}
        onChange={(entry) => counter.replace(tabId, { ...line, entry })}
        onConfirm={(ownerQuantity) => void counter.answer(tabId, line, { ownerQuantity })}
      />
    </div>
  )
}

export function PendingCard({ counter, tabId, line }: Props) {
  if (line.stale) {
    return (
      <div className="question">
        <p>{line.stale === 'failed' ? t('card.recheckFailed') : t('card.rechecking')}</p>
        {line.stale === 'failed' && (
          <button type="button" onClick={() => void counter.recheck(tabId, line)}>
            {t('card.retry')}
          </button>
        )}
      </div>
    )
  }

  return (
    <>
      {asksProduct(line.resolved) && <Choices counter={counter} tabId={tabId} line={line} />}
      {line.picked && (
        <Quantity
          counter={counter}
          tabId={tabId}
          line={line}
          candidate={line.picked.candidate}
        />
      )}
      {line.saving && <p className="hint">{t('card.saving')}</p>}
    </>
  )
}
