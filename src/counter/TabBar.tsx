import { t } from '../i18n'
import { MAX_TABS } from '../order/reducer'
import type { Tab } from '../order/types'
import type { Counter } from './useCounter'

export function TabBar({ counter, active }: { counter: Counter; active: Tab }) {
  const { state, dispatch } = counter
  const name = t('tabs.name', { number: active.number })
  const tabId = active.id

  return (
    <nav className="tabs">
      <div className="tab-list" role="tablist" aria-label={t('tabs.label')}>
        {state.tabs.map((tab) => {
          const waiting = tab.lines.filter((line) => line.status === 'pending').length
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              className="tab"
              aria-selected={tab.id === tabId}
              onClick={() => dispatch({ type: 'tab_selected', tabId: tab.id })}
            >
              {t('tabs.name', { number: tab.number })}
              {waiting > 0 && <small>{t('tabs.waiting', { count: waiting })}</small>}
              {tab.parsing && <small>{t('tabs.reading')}</small>}
            </button>
          )
        })}
      </div>
      <div className="tab-actions">
        <button
          type="button"
          disabled={state.tabs.length >= MAX_TABS}
          onClick={() => dispatch({ type: 'tab_added' })}
        >
          {t('tabs.new')}
        </button>
        <button
          type="button"
          onClick={() =>
            dispatch(
              active.lines.length > 0
                ? { type: 'tab_close_asked', tabId, asking: true }
                : { type: 'tab_closed', tabId },
            )
          }
        >
          {t('tabs.close', { name })}
        </button>
      </div>
      {active.confirmingClose && (
        <div className="question">
          <p>{t('tabs.closeQuestion', { name })}</p>
          <div className="actions">
            <button type="button" onClick={() => dispatch({ type: 'tab_closed', tabId })}>
              {t('tabs.closeYes')}
            </button>
            <button
              type="button"
              onClick={() => dispatch({ type: 'tab_close_asked', tabId, asking: false })}
            >
              {t('tabs.closeNo')}
            </button>
          </div>
        </div>
      )}
    </nav>
  )
}
