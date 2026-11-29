/** Pure. Database writes never happen here: StrictMode runs reducers twice. */
import type { CounterState, Heard, Line, Notice, Tab } from './types'

export const MAX_TABS = 4

export type CounterAction =
  | { type: 'tab_added' }
  | { type: 'tab_selected'; tabId: string }
  | { type: 'tab_close_asked'; tabId: string; asking: boolean }
  | { type: 'tab_closed'; tabId: string }
  | { type: 'draft_changed'; tabId: string; draft: string }
  | { type: 'voice_heard'; tabId: string; heard: Heard }
  | { type: 'parse_started'; tabId: string }
  | { type: 'parse_failed'; tabId: string; notice: Notice }
  /** `text` is what was submitted. */
  | { type: 'parse_finished'; tabId: string; text: string; lines: Line[]; notice: Notice | null }
  | { type: 'notice_set'; tabId: string; notice: Notice | null }
  | { type: 'line_replaced'; tabId: string; line: Line }
  | { type: 'line_removed'; tabId: string; lineId: string }
  | { type: 'line_packed'; tabId: string; lineId: string; packed: boolean }

/** Adds a tab, with the lowest free number, and shows it. */
function addTab({ tabs, created }: CounterState): CounterState {
  let number = 1
  while (tabs.some((tab) => tab.number === number)) number += 1
  const tab: Tab = {
    id: `tab-${created + 1}`,
    number,
    draft: '',
    heard: null,
    parsing: false,
    notice: null,
    confirmingClose: false,
    lines: [],
  }
  return { tabs: [...tabs, tab], activeTabId: tab.id, created: created + 1 }
}

export function initialState(): CounterState {
  return addTab({ tabs: [], activeTabId: '', created: 0 })
}

function updateTab(state: CounterState, tabId: string, change: (tab: Tab) => Tab): CounterState {
  return { ...state, tabs: state.tabs.map((tab) => (tab.id === tabId ? change(tab) : tab)) }
}

function closeTab(state: CounterState, tabId: string): CounterState {
  const index = state.tabs.findIndex((tab) => tab.id === tabId)
  if (index === -1) return state
  const tabs = state.tabs.filter((tab) => tab.id !== tabId)
  if (tabs.length === 0) return addTab({ ...state, tabs })
  const activeTabId =
    state.activeTabId === tabId ? tabs[Math.max(index - 1, 0)]!.id : state.activeTabId
  return { ...state, tabs, activeTabId }
}

/** An action for a tab or line that is gone does nothing. */
export function counterReducer(state: CounterState, action: CounterAction): CounterState {
  switch (action.type) {
    case 'tab_added':
      return state.tabs.length < MAX_TABS ? addTab(state) : state
    case 'tab_selected':
      return state.tabs.some((tab) => tab.id === action.tabId)
        ? { ...state, activeTabId: action.tabId }
        : state
    case 'tab_close_asked':
      return updateTab(state, action.tabId, (tab) => ({ ...tab, confirmingClose: action.asking }))
    case 'tab_closed':
      return closeTab(state, action.tabId)
    case 'draft_changed':
      return updateTab(state, action.tabId, (tab) => ({ ...tab, draft: action.draft }))
    case 'voice_heard':
      return updateTab(state, action.tabId, (tab) => ({ ...tab, heard: action.heard }))
    case 'parse_started':
      return updateTab(state, action.tabId, (tab) => ({ ...tab, parsing: true, notice: null }))
    case 'parse_failed':
      return updateTab(state, action.tabId, (tab) => ({
        ...tab,
        parsing: false,
        notice: action.notice,
      }))
    case 'parse_finished':
      return updateTab(state, action.tabId, (tab) => ({
        ...tab,
        parsing: false,
        notice: action.notice,
        // Text that made no card is kept, and so is text edited meanwhile.
        draft: action.lines.length > 0 && tab.draft === action.text ? '' : tab.draft,
        lines: [...tab.lines, ...action.lines],
      }))
    case 'notice_set':
      return updateTab(state, action.tabId, (tab) => ({ ...tab, notice: action.notice }))
    case 'line_replaced':
      return updateTab(state, action.tabId, (tab) => ({
        ...tab,
        lines: tab.lines.map((line) => (line.id === action.line.id ? action.line : line)),
      }))
    case 'line_removed':
      return updateTab(state, action.tabId, (tab) => ({
        ...tab,
        lines: tab.lines.filter((line) => line.id !== action.lineId),
      }))
    case 'line_packed':
      return updateTab(state, action.tabId, (tab) => ({
        ...tab,
        lines: tab.lines.map((line) =>
          line.id === action.lineId && line.status === 'accepted'
            ? { ...line, packed: action.packed }
            : line,
        ),
      }))
  }
}
