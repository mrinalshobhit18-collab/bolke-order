import type { Candidate } from '../catalogue/types'
import { toBaseValue } from '../parser/units'
import type { Line, LineQuantity } from './types'

type Priced = Pick<Candidate, 'pricePaise' | 'packSize' | 'unit'>

export function lineTotalPaise(
  { pricePaise, packSize, unit }: Priced,
  quantity: LineQuantity,
): number {
  if (quantity.kind === 'packs') return pricePaise * quantity.count
  const { value } = quantity.size
  return Math.round(
    (pricePaise * toBaseValue(value, quantity.size.unit)) / toBaseValue(packSize, unit),
  )
}

/** Only accepted lines are counted. */
export function totalPaise(lines: readonly Line[]): number {
  return lines.reduce(
    (sum, line) =>
      line.status === 'accepted' ? sum + lineTotalPaise(line.candidate, line.quantity) : sum,
    0,
  )
}

/** Cards that are not in the total. */
export function excludedCount(lines: readonly Line[]): number {
  return lines.filter((line) => line.status !== 'accepted').length
}

/** The same limits as SPEC.md's unusual quantity: 20 units, or 10 kg or litres. */
const LARGE_COUNT = 20
const LARGE_BASE_MEASURE = 10_000

/** Only for a visual flag. It never blocks or asks. */
export function isLargeQuantity({ packSize, unit }: Priced, quantity: LineQuantity): boolean {
  if (quantity.kind === 'packs') {
    if (quantity.count > LARGE_COUNT) return true
    // Packs of pieces are only counted in packs.
    if (unit === 'piece' || unit === 'packet') return false
    return toBaseValue(quantity.count * packSize, unit) > LARGE_BASE_MEASURE
  }
  const { size } = quantity
  if (size.unit === 'piece' || size.unit === 'packet') return size.value > LARGE_COUNT
  return toBaseValue(size.value, size.unit) > LARGE_BASE_MEASURE
}
