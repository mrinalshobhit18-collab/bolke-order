/**
 * Fixed parser output, written by hand. No model or network is involved. The
 * items go through the real `resolveItems` and the real M1 lookup.
 */
import type { Intent, ParsedItem, ParsedOrder } from '../../src/parser/contract'
import { resolveItems } from '../../src/parser/resolve'
import type { ResolvedItem } from '../../src/parser/resolve'
import type { CatalogueRepository } from '../../src/catalogue/repository'

export function parsed(
  spokenText: string,
  phrase: string,
  overrides: Partial<ParsedItem> = {},
): ParsedItem {
  return {
    spokenText,
    phrase,
    measure: null,
    count: null,
    countUnit: null,
    unrecognizedUnit: false,
    pricePaise: null,
    confidence: 0.95,
    proposal: null,
    ...overrides,
  }
}

const kg = (value: number) => ({ value, unit: 'kg' as const })
const litres = (value: number) => ({ value, unit: 'l' as const })

export const ITEMS = {
  /** Unique, 1 kg at 45 rupees. */
  sugar1kg: parsed('ek kilo chini', 'chini', { measure: kg(1) }),
  /** Unique, 2 packets at 10 rupees. */
  parle2: parsed('do Parle-G', 'Parle-G', { count: 2 }),
  /** A choice: Gold 370 rupees or Total 410 rupees. */
  safola2l: parsed('Safola do litre wala', 'Safola', { measure: litres(2) }),
  /** The number was missed: flagged, although `quantityFor` still gives 1 kg. */
  sugarNumberMissed: parsed('do chini', 'chini'),
  /** A choice. Picking the 5 kg pack makes the quantity unclear. */
  atta1kg: parsed('ek kilo atta', 'atta', { measure: kg(1) }),
  sugar50kg: parsed('pachas kilo chini', 'chini', { measure: kg(50) }),
  sugarUnknownUnit: parsed('ek bora chini', 'chini', { count: 1, unrecognizedUnit: true }),
  sugarUnsure: parsed('ek kilo chini', 'chini', { measure: kg(1), confidence: 0.4 }),
  /** Only the parser links this phrase to a product. */
  mithai: parsed('ek kilo mithai', 'mithai', {
    measure: kg(1),
    proposal: { productId: 'sugar' },
  }),
  vimBar: parsed('Vim bar', 'Vim bar'),
}

export function order(
  items: ParsedItem[],
  intent: Intent = 'add_items',
  transcript = items.map((item) => item.spokenText).join(', '),
): ParsedOrder {
  return {
    intent,
    lang: 'hi',
    transcript,
    items,
    customer: { name: null, phone: null },
    answer: null,
    removalReasonHint: null,
  }
}

export async function resolveOne(
  item: ParsedItem,
  repository: CatalogueRepository,
): Promise<ResolvedItem> {
  const result = await resolveItems(order([item]), repository)
  if (!result.ok || !result.items[0]) throw new Error('not resolved')
  return result.items[0]
}
