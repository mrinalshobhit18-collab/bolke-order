/**
 * The owner's two language settings. They are separate on purpose: an owner can
 * read one language and speak another. Neither is ever derived from the other.
 *
 * `uiLang` is for display only: screen text, product names, dates and the
 * parchi. It must never reach speech-to-text or the parser.
 *
 * `shopLang` is the language the owner speaks. It is sent to speech-to-text and
 * the parser, and learned aliases are saved under it.
 */
import { LANG_CODES, type LangCode } from '../shared/languages'

interface Setting {
  get: () => LangCode
  set: (lang: LangCode) => void
}

const listeners = new Set<() => void>()

/** Read once, so that the first render is already right. */
function setting(key: string, fallback: LangCode): Setting {
  let current = fallback
  try {
    const stored = globalThis.localStorage?.getItem(key)
    current = LANG_CODES.find((code) => code === stored) ?? fallback
  } catch {
    // Storage can be blocked. The default is used.
  }

  return {
    get: () => current,
    set(lang) {
      current = lang
      try {
        globalThis.localStorage?.setItem(key, lang)
      } catch {
        // The choice then lasts until the page is reloaded.
      }
      listeners.forEach((listener) => listener())
    },
  }
}

const ui = setting('bolke-order.uiLang', 'en')
const shop = setting('bolke-order.shopLang', 'hi')

export const uiLang = ui.get
export const setUiLang = ui.set
export const shopLang = shop.get
export const setShopLang = shop.set

/** Told after either setting changes. Returns the way to stop listening. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
