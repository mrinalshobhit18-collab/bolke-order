/** The Counter List's state. Nothing here is saved across reloads yet. */
import type { Candidate, MatchProvenance, Unit } from '../catalogue/types'
import type { Intent, ParseError } from '../parser/contract'
import type { OrderQuantity, ResolvedItem } from '../parser/resolve'
import type { LangCode } from '../shared/languages'
import type { SpeechError } from '../speech/contract'

export type LineQuantity = Exclude<OrderQuantity, { kind: 'unclear' }>

export type AddedBy = MatchProvenance['addedBy']

/** What the owner has typed into a quantity editor so far. */
export interface QuantityEntry {
  value: string
  unit: Unit
}

interface LineBase {
  id: string
  resolved: ResolvedItem
  lang: LangCode
}

/** A yellow card. It is a question for the owner and is not in the order. */
export interface PendingLine extends LineBase {
  status: 'pending'
  picked: { candidate: Candidate; addedBy: AddedBy } | null
  /** null until the owner types. It never starts with a quantity filled in. */
  entry: QuantityEntry | null
  /** The owner asked to change a quantity that was only waiting for a yes. */
  editing: boolean
  saving: boolean
  /** The lookup may predate a rejection, so its choices cannot be used. */
  stale: 'refreshing' | 'failed' | null
}

/** A green card: a line of the order. */
export interface AcceptedLine extends LineBase {
  status: 'accepted'
  candidate: Candidate
  quantity: LineQuantity
  /** Kept unchanged for as long as the line exists. */
  provenance: MatchProvenance
  panel: 'none' | 'quantity' | 'removal'
  entry: QuantityEntry | null
  saving: boolean
  /** The owner has bagged it. For the owner only: never priced or sent. */
  packed: boolean
}

/** A red card. */
export interface UnmatchedLine extends LineBase {
  status: 'unmatched'
}

export type Line = PendingLine | AcceptedLine | UnmatchedLine

/** Codes, not messages: the screen translates them through src/i18n. */
export type Notice =
  | { code: 'parse_error'; error: ParseError }
  | { code: 'catalogue_error' }
  | { code: 'intent_ignored'; intent: Intent }
  | { code: 'no_items' }
  | { code: 'choice_not_saved' }
  | { code: 'removal_not_saved' }
  /** `canRetry` means the same recording can be sent again. */
  | { code: 'speech_error'; error: SpeechError; canRetry: boolean }
  | { code: 'recording_cancelled' }

/** What the mic last heard for a tab. It stays on screen beside the cards. */
export interface Heard {
  text: string
  /** The recording was stopped at the time limit. */
  truncated: boolean
}

export interface Tab {
  /** Never reused, so that a late result cannot reach a newer tab. */
  id: string
  /** Shown to the owner. */
  number: number
  draft: string
  heard: Heard | null
  parsing: boolean
  notice: Notice | null
  confirmingClose: boolean
  lines: Line[]
}

export interface CounterState {
  tabs: Tab[]
  activeTabId: string
  /** How many tabs have ever been made. */
  created: number
}
