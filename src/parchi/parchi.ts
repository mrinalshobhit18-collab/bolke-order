/** The customer's list, built from a tab's accepted lines. Pure and on-device. */
import { SHOP_NAME } from '../config'
import type { VoiceSession } from '../counter/useVoice'
import { formatDateTime, formatPrice, formatQuantity, productName, t } from '../i18n'
import { excludedCount, lineTotalPaise, totalPaise } from '../order/pricing'
import type { AcceptedLine, Line, Tab } from '../order/types'

export interface ParchiItem {
  id: string
  name: string
  quantity: string
  amountPaise: number
}

export interface Parchi {
  issuedAt: Date
  /** The saved customer it is for. The pehchaan never goes on a parchi. */
  customerName: string | null
  items: ParchiItem[]
  totalPaise: number
  /** For the owner only. It is never part of the customer's message. */
  excluded: number
}

const isAccepted = (line: Line): line is AcceptedLine => line.status === 'accepted'

/** A line break in a name would look like another line of the parchi. */
const oneLine = (name: string) => name.replace(/\s+/g, ' ').trim()

export function buildParchi(
  lines: readonly Line[],
  issuedAt: Date,
  customerName: string | null = null,
): Parchi {
  return {
    issuedAt,
    customerName: customerName === null ? null : oneLine(customerName),
    items: lines.filter(isAccepted).map(({ id, candidate, quantity }) => ({
      id,
      name: oneLine(productName(candidate)),
      quantity: formatQuantity(candidate, quantity),
      amountPaise: lineTotalPaise(candidate, quantity),
    })),
    totalPaise: totalPaise(lines),
    excluded: excludedCount(lines),
  }
}

/** Plain text. Two lines an item, because WhatsApp cannot line up columns. */
export function parchiText({ issuedAt, customerName, items, totalPaise }: Parchi): string {
  return [
    SHOP_NAME,
    formatDateTime(issuedAt),
    ...(customerName === null ? [] : [t('parchi.for', { name: customerName })]),
    '',
    ...items.flatMap((item, index) => [
      t('parchi.itemName', { number: index + 1, name: item.name }),
      t('parchi.itemAmount', { quantity: item.quantity, price: formatPrice(item.amountPaise) }),
    ]),
    '',
    t('parchi.total', { total: formatPrice(totalPaise) }),
    '',
    t('parchi.footer'),
  ].join('\n')
}

export type SendBlocker = 'nothing' | 'adding' | 'mic_on' | 'editing'

/** Why the parchi cannot be sent now, or null. Yellow and red lines do not block. */
export function sendBlocker(
  tab: Pick<Tab, 'id' | 'lines' | 'parsing'>,
  session: VoiceSession | null,
): SendBlocker | null {
  const accepted = tab.lines.filter(isAccepted)
  if (accepted.length === 0) return 'nothing'
  if (tab.parsing || session?.tabId === tab.id) return 'adding'
  // Leaving for WhatsApp hides the app, which cancels an open mic.
  if (session && session.status !== 'transcribing') return 'mic_on'
  // The line, or its quantity, is about to change.
  if (accepted.some((line) => line.panel !== 'none')) return 'editing'
  return null
}
