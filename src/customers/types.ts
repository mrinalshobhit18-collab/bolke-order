/** A saved customer. It is kept on this device only. */
export interface Customer {
  /** The unique ID, exactly as `readPhone` returns it: 91 and ten digits. */
  phone: string
  name: string
  /** The owner's private note that tells same-name people apart. */
  pehchaan: string | null
  /** When it was saved, then when WhatsApp was last opened for it. */
  lastUsed: number
}

export interface PehchaanUpdate {
  phone: string
  pehchaan: string
}
