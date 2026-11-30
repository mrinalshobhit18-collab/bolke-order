import { useEffect, useState, useSyncExternalStore } from 'react'
import './App.css'
import { CounterList } from './counter/CounterList'
import { openServices } from './counter/openServices'
import type { Services } from './counter/services'
import { t } from './i18n'
import { subscribe, uiLang } from './settings/language'

/** `services` is passed only by tests. */
export default function App({ services }: { services?: Services }) {
  const [opened, setOpened] = useState<Services | 'failed' | null>(null)
  // A new screen language renders everything below again. Nothing is remounted,
  // so open parchis are kept.
  const screenLang = useSyncExternalStore(subscribe, uiLang)

  useEffect(() => {
    document.documentElement.lang = screenLang
  }, [screenLang])

  useEffect(() => {
    if (services) return
    let current = true
    openServices().then(
      (value) => current && setOpened(value),
      () => current && setOpened('failed'),
    )
    return () => {
      current = false
    }
  }, [services])

  const ready = services ?? opened
  if (ready === 'failed') return <p className="boot">{t('app.openError')}</p>
  if (!ready) return <p className="boot">{t('app.loading')}</p>
  return <CounterList services={ready} />
}
