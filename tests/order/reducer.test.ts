import { describe, expect, it } from 'vitest'
import { MAX_TABS, counterReducer, initialState } from '../../src/order/reducer'
import type { CounterAction } from '../../src/order/reducer'
import type { CounterState, Line } from '../../src/order/types'
import { setup } from '../catalogue/helpers'
import { createLine } from '../../src/order/lines'
import { ITEMS, resolveOne } from './fixtures'

const run = (state: CounterState, ...actions: CounterAction[]) =>
  actions.reduce(counterReducer, state)

const ids = (state: CounterState) => state.tabs.map((tab) => tab.id)

async function sugarLine(id: string): Promise<Line> {
  const { repository } = await setup()
  return createLine(id, await resolveOne(ITEMS.sugar1kg, repository), 'hi')
}

describe('tabs', () => {
  it('starts with one empty tab', () => {
    const state = initialState()

    expect(state.tabs).toHaveLength(1)
    expect(state.activeTabId).toBe(state.tabs[0]?.id)
    expect(state.tabs[0]).toMatchObject({ number: 1, draft: '', lines: [], parsing: false })
  })

  it('allows four at most', () => {
    const add: CounterAction = { type: 'tab_added' }
    const state = run(initialState(), add, add, add, add, add)

    expect(MAX_TABS).toBe(4)
    expect(state.tabs).toHaveLength(4)
    expect(state.activeTabId).toBe(state.tabs[3]?.id)
  })

  it('never reuses an ID, and always keeps one tab', () => {
    const first = initialState()
    const closed = run(first, { type: 'tab_closed', tabId: first.activeTabId })

    expect(closed.tabs).toHaveLength(1)
    expect(ids(closed)).not.toEqual(ids(first))
    expect(closed.activeTabId).toBe(closed.tabs[0]?.id)
  })

  it('shows the lowest free number', () => {
    const two = run(initialState(), { type: 'tab_added' }, { type: 'tab_added' })
    const state = run(two, { type: 'tab_closed', tabId: two.tabs[1]!.id }, { type: 'tab_added' })

    expect(state.tabs.map((tab) => tab.number).sort()).toEqual([1, 2, 3])
  })

  it('keeps each tab separate', async () => {
    const two = run(initialState(), { type: 'tab_added' })
    const [a, b] = ids(two) as [string, string]

    const state = run(
      two,
      { type: 'draft_changed', tabId: a, draft: 'chini' },
      { type: 'parse_started', tabId: a },
      {
        type: 'parse_finished',
        tabId: a,
        text: 'chini',
        lines: [await sugarLine('line-1')],
        notice: null,
      },
    )

    expect(state.tabs[0]).toMatchObject({ draft: '', parsing: false })
    expect(state.tabs[0]?.lines).toHaveLength(1)
    expect(state.tabs[1]).toEqual(two.tabs[1])
    expect(state.activeTabId).toBe(b)
  })

  it('keeps text that was changed while parsing', () => {
    const start = initialState()
    const tabId = start.activeTabId
    const state = run(
      start,
      { type: 'draft_changed', tabId, draft: 'something new' },
      { type: 'parse_finished', tabId, text: 'chini', lines: [], notice: null },
    )

    expect(state.tabs[0]?.draft).toBe('something new')
  })

  it('ignores a result for a tab or line that is gone', async () => {
    const start = initialState()
    const line = await sugarLine('line-1')
    const state = run(
      start,
      { type: 'parse_finished', tabId: 'gone', text: '', lines: [line], notice: null },
      { type: 'line_replaced', tabId: start.activeTabId, line },
      { type: 'line_removed', tabId: start.activeTabId, lineId: 'gone' },
      { type: 'tab_selected', tabId: 'gone' },
    )

    expect(state).toEqual(start)
  })
})
