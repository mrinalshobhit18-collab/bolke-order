/**
 * The page's one sample order. A test checks every price against the seed
 * catalogue, so the page cannot drift from what the app would charge. The
 * catalogue itself is not imported: it would double the size of the page.
 */
export const DEMO_LINES = [
  { productId: 'sugar', variantId: 'sugar--1kg', packs: 1, rupees: 45 },
  { productId: 'maggi', variantId: 'maggi--70g', packs: 2, rupees: 28 },
  { productId: 'safola-gold', variantId: 'safola-gold--2l', packs: 1, rupees: 370 },
] as const

export const DEMO_TOTAL = DEMO_LINES.reduce((sum, line) => sum + line.rupees, 0)

/** The wire reply, cut down to the fields worth showing. Not UI text. */
export const DEMO_JSON = `[
  { "phrase": "cheeni",  "quantity": 1, "unit": "kg" },
  { "phrase": "Maggi",   "quantity": 2, "unit": "packet" },
  { "phrase": "Saffola", "quantity": 2, "unit": "l" }
]`
