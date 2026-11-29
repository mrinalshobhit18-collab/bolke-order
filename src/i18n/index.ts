/** All screen text comes from here. English only until other files are added. */
import en from './en.json'
import type { Candidate, Size, Unit } from '../catalogue/types'
import { UI_LANG } from '../config'
import type { LineQuantity } from '../order/types'

export type MessageKey = keyof typeof en

export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole))
}

export function formatPrice(paise: number): string {
  const digits = paise % 100 === 0 ? 0 : 2
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(paise / 100)
}

const DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export const formatDateTime = (date: Date): string => DATE_TIME.format(date)

const DATE = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export const formatDate = (date: Date): string => DATE.format(date)

const CHOICES = new Intl.ListFormat('en-IN', { type: 'disjunction' })

/** "A or B", or "A, B or C". */
export const formatChoices = (choices: readonly string[]): string => CHOICES.format(choices)

export const unitName = (unit: Unit): string => t(`unit.${unit}`)

export const formatSize = ({ value, unit }: Size): string =>
  t('quantity.size', { value, unit: unitName(unit) })

export const packSizeOf = ({ packSize, unit }: Candidate): string =>
  formatSize({ value: packSize, unit })

export function formatQuantity(candidate: Candidate, quantity: LineQuantity): string {
  return quantity.kind === 'amount'
    ? formatSize(quantity.size)
    : t('quantity.packsOf', { count: quantity.count, size: packSizeOf(candidate) })
}

/** A product name is catalogue data, not screen text. */
export const productName = (candidate: Candidate): string =>
  candidate.localNames[UI_LANG] ?? candidate.name
