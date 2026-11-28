export const LANG_CODES = ['hi', 'bn', 'mr', 'te', 'ta', 'gu', 'kn', 'ml', 'or', 'pa', 'en'] as const

export type LangCode = (typeof LANG_CODES)[number]
