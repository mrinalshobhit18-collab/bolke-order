/**
 * The Counter List's actions. Every database write starts in a handler here,
 * from an owner's tap, and never in a reducer or an effect.
 */
import { useLayoutEffect, useReducer, useRef } from 'react'
import { normalizeText } from '../catalogue/normalize'
import type { Candidate, RemovalReason } from '../catalogue/types'
import type { ParsedOrder } from '../parser/contract'
import { resolveItems } from '../parser/resolve'
import type { ResolveResult } from '../parser/resolve'
import { acceptLine, addedByFor, createLine, selectionFor, waitingLine } from '../order/lines'
import type { Answer } from '../order/lines'
import { counterReducer, initialState } from '../order/reducer'
import type { AcceptedLine, Line, Notice, PendingLine, Tab } from '../order/types'
import { shopLang } from '../settings/language'
import type { Services } from './services'

function ignoredNotice(order: ParsedOrder): Notice {
  return order.intent === 'unknown' || order.intent === 'add_items'
    ? { code: 'no_items' }
    : { code: 'intent_ignored', intent: order.intent }
}

export function useCounter({ parseOrder, repository }: Services) {
  const [state, dispatch] = useReducer(counterReducer, undefined, initialState)

  /** The latest rendered state, for work that resumes after an await. */
  const latest = useRef(state)
  useLayoutEffect(() => {
    latest.current = state
  }, [state])

  const lineCount = useRef(0)
  /** Lines with a write in flight, so that a second tap does nothing. */
  const busy = useRef(new Set<string>())
  /** Goes up with each rejection. An older lookup may not know about it. */
  const rejections = useRef(0)
  /** The latest second lookup of each line. Older results are dropped. */
  const rechecks = useRef(new Map<string, number>())

  const replace = (tabId: string, line: Line) => dispatch({ type: 'line_replaced', tabId, line })
  const notify = (tabId: string, notice: Notice | null) =>
    dispatch({ type: 'notice_set', tabId, notice })

  /** The tab as it is now, for work that resumes after an await. */
  const tabNow = (tabId: string) => latest.current.tabs.find((tab) => tab.id === tabId)

  async function resolveUpToDate(order: ParsedOrder): Promise<ResolveResult> {
    let seen: number
    let result: ResolveResult
    do {
      seen = rejections.current
      result = await resolveItems(order, repository)
    } while (seen !== rejections.current)
    return result
  }

  async function submit({ id: tabId, draft: text, parsing }: Tab): Promise<void> {
    if (parsing || text.trim() === '') return
    dispatch({ type: 'parse_started', tabId })
    const fail = (notice: Notice) => dispatch({ type: 'parse_failed', tabId, notice })

    const started = performance.now()
    const parsed = await parseOrder({ text, lang: shopLang() })
    const parsedAt = performance.now()
    if (!parsed.ok) return fail({ code: 'parse_error', error: parsed.error })

    const { order } = parsed
    // `resolveItems` also looks up items to remove or change. Turning those
    // into cards would add what the owner asked to take away.
    if (order.intent !== 'add_items' || order.items.length === 0) {
      return fail(ignoredNotice(order))
    }

    const resolved = await resolveUpToDate(order)
    if (!resolved.ok) return fail({ code: 'catalogue_error' })
    // Timings only: the text can hold names and phone numbers.
    console.info(
      `parse ${Math.round(parsedAt - started)}ms, ` +
        `resolve ${Math.round(performance.now() - parsedAt)}ms`,
    )

    const lines = resolved.items.map((item) => {
      lineCount.current += 1
      return createLine(`line-${lineCount.current}`, item, order.lang)
    })
    dispatch({ type: 'parse_finished', tabId, text, lines, notice: null })
  }

  /** Accepts the line if the gate allows it. Otherwise it stays a question. */
  async function answer(tabId: string, line: PendingLine, reply: Answer = {}): Promise<void> {
    if (busy.current.has(line.id)) return
    const accepted = acceptLine(line, reply)
    if (!accepted.ok) return replace(tabId, line)

    const selection = selectionFor(line)
    if (!selection) return replace(tabId, accepted.line)

    busy.current.add(line.id)
    replace(tabId, { ...line, saving: true })
    try {
      await repository.recordSelection(selection)
    } catch {
      notify(tabId, { code: 'choice_not_saved' })
    }
    replace(tabId, accepted.line)
    busy.current.delete(line.id)
  }

  function pick(tabId: string, line: PendingLine, candidate: Candidate): Promise<void> {
    const same =
      line.picked?.candidate.productId === candidate.productId &&
      line.picked.candidate.variantId === candidate.variantId
    return answer(tabId, {
      ...line,
      picked: { candidate, addedBy: addedByFor(line.resolved, candidate) },
      // What was typed belongs to the product it was typed for.
      entry: same ? line.entry : null,
      editing: same && line.editing,
    })
  }

  /** Looks a waiting line up again. It never accepts it. */
  async function recheck(tabId: string, line: PendingLine): Promise<void> {
    const token = (rechecks.current.get(line.id) ?? 0) + 1
    rechecks.current.set(line.id, token)
    const cleared: PendingLine = { ...line, picked: null, entry: null, editing: false }
    replace(tabId, { ...cleared, stale: 'refreshing' })

    const result = await resolveItems(
      {
        intent: 'add_items',
        lang: line.lang,
        transcript: line.resolved.item.spokenText,
        items: [line.resolved.item],
        customer: { name: null, phone: null },
        answer: null,
        removalReasonHint: null,
      },
      repository,
    )
    if (rechecks.current.get(line.id) !== token) return
    const [resolved] = result.ok ? result.items : []
    replace(
      tabId,
      resolved ? waitingLine(line.id, resolved, line.lang) : { ...cleared, stale: 'failed' },
    )
  }

  /** Waiting lines whose choices a rejection of this phrase can change. */
  function waitingFor(phrase: string): Array<{ tabId: string; line: PendingLine }> {
    const wanted = normalizeText(phrase)
    return latest.current.tabs.flatMap((tab) =>
      tab.lines.flatMap((line) =>
        line.status === 'pending' &&
        !line.saving &&
        normalizeText(line.resolved.lookup.query.phrase) === wanted
          ? [{ tabId: tab.id, line }]
          : [],
      ),
    )
  }

  async function remove(tabId: string, line: AcceptedLine, reason: RemovalReason): Promise<void> {
    if (busy.current.has(line.id)) return
    busy.current.add(line.id)

    const phrase = reason === 'wrong_product' ? line.provenance.query?.phrase : undefined
    const affected = phrase === undefined ? [] : waitingFor(phrase)
    if (phrase !== undefined) rejections.current += 1
    // Disabled before the write, so no old choice can be tapped meanwhile.
    for (const waiting of affected) {
      replace(waiting.tabId, { ...waiting.line, picked: null, stale: 'refreshing' })
    }
    replace(tabId, { ...line, saving: true })

    try {
      await repository.recordRemoval({ reason, match: line.provenance })
    } catch {
      notify(tabId, { code: 'removal_not_saved' })
    }
    dispatch({ type: 'line_removed', tabId, lineId: line.id })
    busy.current.delete(line.id)
    await Promise.all(affected.map((waiting) => recheck(waiting.tabId, waiting.line)))
  }

  return { state, dispatch, notify, tabNow, replace, submit, answer, pick, recheck, remove }
}

export type Counter = ReturnType<typeof useCounter>
