/**
 * The Send action of one tab. Give it the tab's ID as its key: what is typed
 * here must never carry over to another customer's parchi.
 */
import { useState } from 'react'
import { sameName } from '../customers/match'
import type { CustomerRepository } from '../customers/repository'
import type { Customer } from '../customers/types'
import { t } from '../i18n'
import { packingProgress } from '../order/packing'
import type { Tab } from '../order/types'
import { buildParchi, parchiText, sendBlocker } from '../parchi/parchi'
import { readPhone, whatsappLink } from '../parchi/whatsapp'
import { CustomerConfirm } from './CustomerConfirm'
import { CustomerPicker } from './CustomerPicker'
import { PrintSheet } from './PrintSheet'
import { SaveCustomer } from './SaveCustomer'
import { useCustomers } from './useCustomers'
import type { VoiceSession } from './useVoice'

/** The country code is shown apart from the number, which is split to be read. */
const spacedNumber = (number: string) => ({
  first: number.slice(2, 7),
  second: number.slice(7),
})

interface Props {
  tab: Tab
  session: VoiceSession | null
  customers: CustomerRepository
}

export function SendParchi({ tab, session, customers }: Props) {
  /** Set when the panel opens, so the time on the parchi does not move. */
  const [issuedAt, setIssuedAt] = useState<Date | null>(null)
  const [typed, setTyped] = useState('')

  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState(false)
  /** Lasts only while the panel is open. */
  const [reminderDismissed, setReminderDismissed] = useState(false)
  const book = useCustomers(customers, issuedAt !== null)

  const phone = readPhone(typed)
  const number = phone.kind === 'valid' ? phone.number : null
  const saved = book.customers ?? []
  /**
   * Always found from the number, and never kept as state of its own, so the
   * name shown cannot belong to a different number.
   */
  const customer = saved.find((item) => item.phone === number) ?? null
  const namesakes = customer ? sameName(saved, customer.name) : []
  /** Without a pehchaan, the owner cannot tell which one this is. */
  const unlabelled =
    namesakes.length > 1 ? namesakes.filter((item) => item.pehchaan === null) : []
  /** A search with no pick must not fall through to WhatsApp's contact list. */
  const searching = recent || query.trim() !== ''

  const parchi = buildParchi(tab.lines, issuedAt ?? new Date(0), customer?.name ?? null)
  const blocker = sendBlocker(tab, session)
  const text = parchiText(parchi)
  /** Only a reminder to the owner. It must never be part of `blocker` or `href`. */
  const packing = packingProgress(tab.lines)
  const unpacked = packing.total - packing.packed
  const href =
    blocker || phone.kind === 'invalid' || searching || unlabelled.length > 0
      ? null
      : whatsappLink(text, number)

  function closeSearch() {
    setQuery('')
    setRecent(false)
  }

  function pick(picked: Customer) {
    // Without the country code. `readPhone` adds it back.
    setTyped(picked.phone.slice(2))
    closeSearch()
  }

  /** Only a record of use: it must never delay or stop the link. */
  function opened() {
    if (customer) void customers.markUsed(customer.phone).then(book.reload, () => {})
  }

  return (
    <section className="send">
      {parchi.excluded > 0 && (
        <p className="send-warning">
          {parchi.excluded === 1
            ? t('parchi.excludedOne')
            : t('parchi.excludedMany', { count: parchi.excluded })}
        </p>
      )}
      {blocker && <p className="hint">{t(`parchi.blocked.${blocker}`)}</p>}

      {issuedAt === null ? (
        <button
          type="button"
          className="primary wide"
          disabled={blocker !== null}
          onClick={() => setIssuedAt(new Date())}
        >
          {t('parchi.send')}
        </button>
      ) : (
        <>
          {unpacked > 0 && !reminderDismissed && (
            <div className="notice packing-reminder" data-testid="packing-reminder">
              <span>
                {unpacked === 1
                  ? t('packing.reminderOne')
                  : t('packing.reminderMany', { count: unpacked })}
              </span>
              <button
                type="button"
                aria-label={t('packing.dismissLabel')}
                onClick={() => setReminderDismissed(true)}
              >
                {t('packing.dismiss')}
              </button>
            </div>
          )}
          <pre className="parchi-preview" data-testid="parchi-preview">
            {text}
          </pre>

          {book.failed && book.customers === null && (
            <p className="send-warning" role="status">
              {t('customer.loadFailed')}
            </p>
          )}
          {saved.length > 0 && (
            <CustomerPicker
              customers={saved}
              query={query}
              recent={recent}
              onQuery={(value) => {
                setQuery(value)
                setRecent(false)
              }}
              onRecent={(show) => {
                setQuery('')
                setRecent(show)
              }}
              onPick={pick}
            />
          )}

          <label className="phone">
            {t('parchi.phone')}
            <input
              type="tel"
              autoComplete="off"
              value={typed}
              aria-invalid={phone.kind === 'invalid'}
              onChange={(event) => {
                setTyped(event.target.value)
                closeSearch()
              }}
            />
          </label>
          {customer && (
            <CustomerConfirm
              key={customer.phone}
              customer={customer}
              unlabelled={unlabelled}
              customers={customers}
              reload={book.reload}
            />
          )}
          {phone.kind === 'valid' && (
            <p>
              <strong className="send-number">
                {t('parchi.sendingTo', spacedNumber(phone.number))}
              </strong>
            </p>
          )}
          <p className="hint">
            {searching && t('customer.pickOrClose')}
            {!searching && phone.kind === 'invalid' && t('parchi.phoneInvalid')}
            {!searching && phone.kind === 'empty' && t('parchi.pickContact')}
          </p>
          {/* Keyed by the number: what was typed for one never moves to another. */}
          {number !== null && book.customers !== null && !customer && (
            <SaveCustomer
              key={number}
              phone={number}
              saved={saved}
              customers={customers}
              reload={book.reload}
            />
          )}

          <div className="actions">
            {/* A real link: only the owner's tap opens WhatsApp. */}
            {href ? (
              <a
                className="open-whatsapp"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={opened}
              >
                {t('parchi.open')}
              </a>
            ) : (
              <button type="button" className="primary" disabled>
                {t('parchi.open')}
              </button>
            )}
            <button type="button" disabled={blocker !== null} onClick={() => window.print()}>
              {t('parchi.print')}
            </button>
            <button
              type="button"
              onClick={() => {
                setIssuedAt(null)
                setReminderDismissed(false)
                closeSearch()
              }}
            >
              {t('parchi.close')}
            </button>
          </div>
          <PrintSheet parchi={parchi} />
        </>
      )}
    </section>
  )
}
