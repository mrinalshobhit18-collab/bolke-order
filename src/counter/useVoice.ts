/**
 * The mic's actions. A transcript goes into the text box of the tab where
 * recording started, and from there through the same `submit` as typed text.
 */
import { useEffect, useRef, useState } from 'react'
import { shopLang } from '../settings/language'
import type { Recording, SpeechToText, TranscribeResult } from '../speech/speech'
import type { Counter } from './useCounter'

export interface VoiceSession {
  /** The tab the words belong to, whichever tab is on screen. */
  tabId: string
  status: 'starting' | 'listening' | 'transcribing'
  /** `Date.now()` when listening began. */
  since: number
}

/** One tap-to-record, or one retry. Replaced or dropped, never reused. */
interface Active {
  tabId: string
  recording: Recording | null
  status: VoiceSession['status']
}

interface Retry {
  recording: Recording
  send: () => Promise<TranscribeResult>
  truncated: boolean
}

export function useVoice(counter: Counter, speech: SpeechToText) {
  const [session, setSession] = useState<VoiceSession | null>(null)
  /** Only one at a time. Work that is no longer this has been cancelled. */
  const active = useRef<Active | null>(null)
  /** Failed uploads that can be sent again, by tab. */
  const retries = useRef(new Map<string, Retry>())

  function show(next: Active | null): void {
    active.current = next
    setSession(next && { tabId: next.tabId, status: next.status, since: Date.now() })
  }

  function cancel(): void {
    active.current?.recording?.cancel()
    show(null)
  }

  function discardRetry(tabId: string): void {
    retries.current.get(tabId)?.recording.cancel()
    retries.current.delete(tabId)
  }

  async function deliver(
    mine: Active & { recording: Recording },
    result: TranscribeResult,
    truncated: boolean,
    stoppedAt: number,
  ): Promise<void> {
    const { tabId, recording } = mine
    // Freed now, so that the next customer can be recorded while this one parses.
    show(null)

    if (!result.ok) {
      const { error, retry } = result
      if (retry) retries.current.set(tabId, { recording, send: retry, truncated })
      counter.notify(tabId, { code: 'speech_error', error, canRetry: retry !== undefined })
      return
    }

    const tab = counter.tabNow(tabId)
    if (!tab) return
    const { transcript } = result
    counter.dispatch({ type: 'voice_heard', tabId, heard: { text: transcript, truncated } })
    counter.dispatch({ type: 'draft_changed', tabId, draft: transcript })
    await counter.submit({ ...tab, draft: transcript })
    // The time only: the words can hold names and phone numbers.
    console.info(`voice stop to result ${Math.round(performance.now() - stoppedAt)}ms`)
  }

  async function finish(mine: Active, truncated: boolean): Promise<void> {
    const { recording } = mine
    if (active.current !== mine || mine.status !== 'listening' || !recording) return
    const stoppedAt = performance.now()
    mine.status = 'transcribing'
    show(mine)
    const result = await recording.stop()
    if (active.current !== mine) return
    await deliver({ ...mine, recording }, result, truncated, stoppedAt)
  }

  async function begin(tabId: string): Promise<void> {
    const tab = counter.tabNow(tabId)
    if (!tab || tab.parsing) return
    const mine: Active = { tabId, recording: null, status: 'starting' }
    show(mine)
    discardRetry(tabId)
    counter.notify(tabId, null)
    speech.warmUp()

    const started = await speech.start({
      lang: shopLang(),
      onLimit: () => void finish(mine, true),
    })
    if (active.current !== mine) {
      // Cancelled while the mic was opening, so it must not stay on.
      if (started.ok) started.recording.cancel()
      return
    }
    if (!started.ok) {
      show(null)
      counter.notify(tabId, { code: 'speech_error', error: started.error, canRetry: false })
      return
    }
    mine.recording = started.recording
    mine.status = 'listening'
    show(mine)
  }

  /** The mic button: starts, or stops what is being recorded. */
  function toggle(tabId: string): void {
    // Read from the ref, so that a quick second tap sees the first one.
    const current = active.current
    if (!current) void begin(tabId)
    else if (current.status === 'listening') void finish(current, false)
  }

  async function retry(tabId: string): Promise<void> {
    const entry = retries.current.get(tabId)
    const tab = counter.tabNow(tabId)
    if (!entry || !tab || tab.parsing || active.current) return
    retries.current.delete(tabId)
    const { recording, send, truncated } = entry
    const mine: Active & { recording: Recording } = { tabId, recording, status: 'transcribing' }
    show(mine)
    counter.notify(tabId, null)
    const startedAt = performance.now()
    const result = await send()
    if (active.current !== mine) return
    await deliver(mine, result, truncated, startedAt)
  }

  // Closing a tab drops its recording and any audio kept for a retry.
  const { tabs } = counter.state
  useEffect(() => {
    const open = new Set(tabs.map((tab) => tab.id))
    if (active.current && !open.has(active.current.tabId)) cancel()
    for (const tabId of [...retries.current.keys()]) {
      if (!open.has(tabId)) discardRetry(tabId)
    }
  }, [tabs])

  const { dispatch } = counter

  // The mic never stays on while the app is hidden or after the screen closes.
  useEffect(() => {
    const onVisibility = () => {
      const current = active.current
      if (!document.hidden || !current || current.status === 'transcribing') return
      cancel()
      const notice = { code: 'recording_cancelled' } as const
      dispatch({ type: 'notice_set', tabId: current.tabId, notice })
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      active.current?.recording?.cancel()
      active.current = null
    }
    // `dispatch` never changes, so this runs once for each time on screen.
  }, [dispatch])

  return { session, toggle, retry }
}

export type Voice = ReturnType<typeof useVoice>
