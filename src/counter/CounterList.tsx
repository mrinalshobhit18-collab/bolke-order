import { formatPrice, t } from '../i18n'
import { packingProgress } from '../order/packing'
import { excludedCount, totalPaise } from '../order/pricing'
import { LanguageSettings } from './LanguageSettings'
import { LineCard } from './LineCard'
import { MicButton } from './MicButton'
import { OrderInput } from './OrderInput'
import { SendParchi } from './SendParchi'
import type { Services } from './services'
import { TabBar } from './TabBar'
import { useCounter } from './useCounter'
import { useVoice } from './useVoice'

export function CounterList({ services }: { services: Services }) {
  const counter = useCounter(services)
  const voice = useVoice(counter, services.speech)
  const { tabs, activeTabId } = counter.state
  const tab = tabs.find((item) => item.id === activeTabId)
  if (!tab) return null
  const excluded = excludedCount(tab.lines)
  const packing = packingProgress(tab.lines)

  return (
    <main className="counter">
      <LanguageSettings
        speechLocked={voice.session !== null || tabs.some((item) => item.parsing)}
      />
      <header>
        <TabBar counter={counter} active={tab} />
        <div className="total">
          <span>{t('total.label')}</span>
          <strong data-testid="total">{formatPrice(totalPaise(tab.lines))}</strong>
          {packing.total > 0 && (
            <small className="packed-progress" data-testid="packed-progress">
              {packing.packed === 0 && t('packing.none')}
              {packing.packed > 0 &&
                packing.packed < packing.total &&
                t('packing.some', { packed: packing.packed, total: packing.total })}
              {packing.packed === packing.total && t('packing.all')}
            </small>
          )}
          {excluded > 0 && <small>{t('total.excluded', { count: excluded })}</small>}
        </div>
      </header>
      <MicButton voice={voice} tabs={tabs} tab={tab} />
      <OrderInput counter={counter} voice={voice} tab={tab} />
      {tab.lines.length === 0 ? (
        <p className="empty">{t('list.empty')}</p>
      ) : (
        <ul className="lines">
          {tab.lines.map((line) => (
            <LineCard key={line.id} counter={counter} tabId={tab.id} line={line} />
          ))}
        </ul>
      )}
      {tab.lines.length > 0 && (
        <SendParchi
          key={tab.id}
          tab={tab}
          session={voice.session}
          customers={services.customers}
        />
      )}
    </main>
  )
}
