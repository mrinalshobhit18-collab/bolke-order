/**
 * The Send action of one tab. Give it the tab's ID as its key: what is typed
 * here must never carry over to another customer's parchi.
 */
import { useState } from 'react'
import { t } from '../i18n'
import type { Tab } from '../order/types'
import { buildParchi, parchiText, sendBlocker } from '../parchi/parchi'
import { readPhone, whatsappLink } from '../parchi/whatsapp'
import { PrintSheet } from './PrintSheet'
import type { VoiceSession } from './useVoice'

/** The country code is shown apart from the number, which is split to be read. */
const spacedNumber = (number: string) => ({
  first: number.slice(2, 7),
  second: number.slice(7),
})

export function SendParchi({ tab, session }: { tab: Tab; session: VoiceSession | null }) {
  /** Set when the panel opens, so the time on the parchi does not move. */
  const [issuedAt, setIssuedAt] = useState<Date | null>(null)
  const [typed, setTyped] = useState('')

  const parchi = buildParchi(tab.lines, issuedAt ?? new Date(0))
  const blocker = sendBlocker(tab, session)
  const text = parchiText(parchi)
  const phone = readPhone(typed)
  const href =
    blocker || phone.kind === 'invalid'
      ? null
      : whatsappLink(text, phone.kind === 'valid' ? phone.number : null)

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
          <pre className="parchi-preview" data-testid="parchi-preview">
            {text}
          </pre>

          <label className="phone">
            {t('parchi.phone')}
            <input
              type="tel"
              autoComplete="off"
              value={typed}
              aria-invalid={phone.kind === 'invalid'}
              onChange={(event) => setTyped(event.target.value)}
            />
          </label>
          {phone.kind === 'valid' && (
            <p>
              <strong className="send-number">
                {t('parchi.sendingTo', spacedNumber(phone.number))}
              </strong>
            </p>
          )}
          <p className="hint">
            {phone.kind === 'invalid' && t('parchi.phoneInvalid')}
            {phone.kind === 'empty' && t('parchi.pickContact')}
          </p>

          <div className="actions">
            {/* A real link: only the owner's tap opens WhatsApp. */}
            {href ? (
              <a className="open-whatsapp" href={href} target="_blank" rel="noopener noreferrer">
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
            <button type="button" onClick={() => setIssuedAt(null)}>
              {t('parchi.close')}
            </button>
          </div>
          <PrintSheet parchi={parchi} />
        </>
      )}
    </section>
  )
}
