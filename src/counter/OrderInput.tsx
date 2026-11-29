import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import { MAX_TEXT_LENGTH } from '../parser/contract'
import type { Notice, Tab } from '../order/types'
import type { Counter } from './useCounter'

function noticeText(notice: Notice): string {
  switch (notice.code) {
    case 'parse_error': {
      const { error } = notice
      if (error.code === 'rate_limited' && error.retryAfterSeconds !== null) {
        return t('notice.parse.rate_limited_seconds', {
          seconds: Math.ceil(error.retryAfterSeconds),
        })
      }
      return t(`notice.parse.${error.code}`)
    }
    case 'intent_ignored': {
      const key: MessageKey =
        notice.intent === 'remove_item' || notice.intent === 'change_quantity'
          ? 'notice.changes_unsupported'
          : 'notice.command_unsupported'
      return t(key)
    }
    default:
      return t(`notice.${notice.code}`)
  }
}

export function OrderInput({ counter, tab }: { counter: Counter; tab: Tab }) {
  const { draft, parsing, notice } = tab
  const canRetry = notice?.code === 'parse_error' || notice?.code === 'catalogue_error'
  const empty = draft.trim() === ''

  return (
    <form
      className="order-input"
      onSubmit={(event) => {
        event.preventDefault()
        void counter.submit(tab)
      }}
    >
      <div className="order-row">
        <input
          type="text"
          aria-label={t('input.label')}
          placeholder={t('input.label')}
          maxLength={MAX_TEXT_LENGTH}
          value={draft}
          onChange={(event) =>
            counter.dispatch({ type: 'draft_changed', tabId: tab.id, draft: event.target.value })
          }
        />
        <button type="submit" className="primary" disabled={parsing || empty}>
          {parsing ? t('input.adding') : t('input.add')}
        </button>
      </div>
      {notice && (
        <div className="notice" role="status">
          <span>{noticeText(notice)}</span>
          {canRetry && (
            <button type="submit" disabled={parsing || empty}>
              {t('input.retry')}
            </button>
          )}
        </div>
      )}
    </form>
  )
}
