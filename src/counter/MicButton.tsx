/** The mic, and the words it last heard for the tab on screen. */
import { useEffect, useState } from 'react'
import { t } from '../i18n'
import type { Tab } from '../order/types'
import type { Voice, VoiceSession } from './useVoice'

/** Whole seconds since listening began. */
function useSeconds(session: VoiceSession | null): number {
  const since = session?.status === 'listening' ? session.since : null
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (since === null) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [since])

  return since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000))
}

interface Props {
  voice: Voice
  tabs: readonly Tab[]
  tab: Tab
}

export function MicButton({ voice, tabs, tab }: Props) {
  const { session } = voice
  const seconds = useSeconds(session)
  const other =
    session && session.tabId !== tab.id
      ? tabs.find((item) => item.id === session.tabId)
      : undefined
  const name = other ? t('tabs.name', { number: other.number }) : null

  function label(): string {
    switch (session?.status) {
      case undefined:
        return t('voice.start')
      case 'starting':
        return t('voice.starting')
      case 'listening':
        return name ? t('voice.stopFor', { name, seconds }) : t('voice.stop', { seconds })
      case 'transcribing':
        return name ? t('voice.transcribingFor', { name }) : t('voice.transcribing')
    }
  }

  const recording = session?.status === 'listening'

  return (
    <div className="voice">
      <button
        type="button"
        className={recording ? 'mic recording' : 'mic primary'}
        disabled={session ? !recording : tab.parsing}
        onClick={() => voice.toggle(tab.id)}
      >
        {label()}
      </button>
      {tab.heard && (
        <p className="heard" role="status">
          <span data-testid="heard">{t('voice.heard', { text: tab.heard.text })}</span>
          {tab.heard.truncated && <small>{t('voice.limit')}</small>}
        </p>
      )}
    </div>
  )
}
