/** The parser's JSON contract, shared by the server function and the app. */
import type { LangCode } from '../shared/languages'
import type { ParserProposal, RemovalReason, Size } from '../catalogue/types'

export const PARSE_PATH = '/api/parse'
export const MAX_TEXT_LENGTH = 500

export const INTENTS = [
  'add_items',
  'answer',
  'remove_item',
  'change_quantity',
  'new_product',
  'show_total',
  'send_whatsapp',
  'print',
  /** No item or command: ignore it rather than guess. */
  'unknown',
] as const
export type Intent = (typeof INTENTS)[number]

export const WIRE_UNITS = ['g', 'kg', 'ml', 'l', 'piece', 'packet', 'dozen', 'other'] as const
export type WireUnit = (typeof WIRE_UNITS)[number]

export const YES_NO = ['yes', 'no'] as const
export type YesNo = (typeof YES_NO)[number]

export interface ParseRequest {
  text: string
  lang: LangCode
}

/** One item exactly as the model returns it. */
export interface WireItem {
  /** The whole item segment, copied from the text. */
  spoken_text: string
  /** The product words only, copied from `spoken_text`. Never translated. */
  phrase: string
  quantity: number | null
  unit: WireUnit | null
  /** Only when a count and a weight or volume were both said. */
  count: number | null
  /** For `new_product` only. */
  price_rupees: number | null
  matched_product_id: string | null
  confidence: number
}

/** Every key is required. Anything not said is null. */
export interface WireResponse {
  intent: Intent
  items: WireItem[]
  customer: { name: string | null; phone: string | null }
  /** `text` is copied from the transcript. It is never translated. */
  answer: { text: string; yes_no: YesNo | null } | null
  removal_reason: RemovalReason | null
}

export interface ParsedItem {
  /** The original words. Becomes `MatchProvenance.spokenText`. */
  spokenText: string
  /** The exact words to look up. */
  phrase: string
  /** A weight or volume. Whether it is a pack size or an amount depends on the product. */
  measure: Size | null
  count: number | null
  countUnit: 'piece' | 'packet' | null
  /** A unit was said that the app does not know. */
  unrecognizedUnit: boolean
  pricePaise: number | null
  confidence: number
  /** Must go through `findByAlias`. It is never an order line by itself. */
  proposal: ParserProposal | null
}

export interface ParsedOrder {
  intent: Intent
  lang: LangCode
  transcript: string
  items: ParsedItem[]
  customer: { name: string | null; phone: string | null }
  answer: { text: string; yesNo: YesNo | null } | null
  /** A hint only. The owner must confirm before any removal is recorded. */
  removalReasonHint: RemovalReason | null
}

/** Codes the server function returns as `{ error: { code } }`. */
export type ApiErrorCode =
  | 'bad_request'
  | 'missing_key'
  | 'bad_config'
  | 'rate_limited'
  | 'upstream_timeout'
  | 'invalid_model_output'
  | 'upstream_error'

/** Codes, not messages: the UI translates them through src/i18n. */
export type ParseError =
  | { code: 'rate_limited'; retryAfterSeconds: number | null }
  | {
      code:
        | 'invalid_response'
        | 'missing_key'
        | 'bad_config'
        | 'offline'
        | 'timeout'
        | 'bad_request'
        | 'server_error'
    }

export type ParseResult =
  | { ok: true; order: ParsedOrder }
  /** The transcript is kept so that the owner can retry. */
  | { ok: false; transcript: string; error: ParseError }
