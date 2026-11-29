/**
 * The owner's pick-list: which green cards are already bagged. It is never part
 * of the price or the parchi.
 */
import { toBaseValue } from '../parser/units'
import type { AcceptedLine, Line, LineQuantity } from './types'

/** Only accepted lines can be packed, so only they are counted. */
export function packingProgress(lines: readonly Line[]): { packed: number; total: number } {
  const accepted = lines.filter((line) => line.status === 'accepted')
  return { packed: accepted.filter((line) => line.packed).length, total: accepted.length }
}

/** Both must be quantities of the same product, so their units are comparable. */
function sameAmount(a: LineQuantity, b: LineQuantity): boolean {
  if (a.kind === 'packs') return b.kind === 'packs' && a.count === b.count
  return (
    b.kind === 'amount' &&
    toBaseValue(a.size.value, a.size.unit) === toBaseValue(b.size.value, b.size.unit)
  )
}

/** A new amount un-packs the line: what is in the bag no longer matches it. */
export function withQuantity(line: AcceptedLine, quantity: LineQuantity): AcceptedLine {
  return {
    ...line,
    quantity,
    packed: line.packed && sameAmount(line.quantity, quantity),
    panel: 'none',
    entry: null,
  }
}
