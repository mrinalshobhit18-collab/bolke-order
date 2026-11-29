/** WhatsApp's click-to-chat link. Opening it never sends anything by itself. */

export type Phone =
  | { kind: 'empty' }
  /** `number` has the country code and no `+`, as wa.me needs it. */
  | { kind: 'valid'; number: string }
  | { kind: 'invalid' }

const SEPARATORS = /[\s().-]/g
/** An Indian mobile number. The prefix is only taken if ten digits follow it. */
const INDIAN_MOBILE = /^(?:\+91|91|0)?([6-9]\d{9})$/

export function readPhone(typed: string): Phone {
  if (typed.trim() === '') return { kind: 'empty' }
  const local = INDIAN_MOBILE.exec(typed.replace(SEPARATORS, ''))?.[1]
  return local ? { kind: 'valid', number: `91${local}` } : { kind: 'invalid' }
}

/** Without a number, WhatsApp asks the owner to pick the contact. */
export function whatsappLink(text: string, number: string | null): string {
  return `https://wa.me/${number ?? ''}?text=${encodeURIComponent(text)}`
}
