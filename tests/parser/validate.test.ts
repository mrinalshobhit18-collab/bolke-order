import { describe, expect, it } from 'vitest'
import type { WireItem } from '../../src/parser/contract'
import { validateResponse } from '../../src/parser/validate'
import { wireItem, wireResponse } from './helpers'

const TEXT = 'ek kilo chini'
const check = (value: unknown, text = TEXT) => validateResponse(value, text)
const withItem = (overrides: Record<string, unknown>) => ({
  ...wireResponse(),
  items: [{ ...wireItem(), ...overrides }],
})

describe('response validation', () => {
  it('accepts a correct response', () => {
    expect(check(wireResponse())).toEqual({ ok: true, value: wireResponse() })
  })

  it.each([
    ['null', null],
    ['a string', 'add_items'],
    ['an array', []],
    ['an empty object', {}],
  ])('rejects %s', (_label, value) => {
    expect(check(value).ok).toBe(false)
  })

  it('rejects an unrecognised intent', () => {
    expect(check({ ...wireResponse(), intent: 'order_pizza' })).toMatchObject({
      ok: false,
      problem: expect.stringContaining('intent'),
    })
  })

  it('accepts the unknown intent and discards its items', () => {
    const result = check({ ...wireResponse({ intent: 'unknown' }), items: [{ junk: 1 }] })

    expect(result).toMatchObject({ ok: true, value: { intent: 'unknown', items: [] } })
  })

  it.each(['intent', 'items', 'customer', 'answer', 'removal_reason'])(
    'rejects a missing %s',
    (key) => {
      const value: Record<string, unknown> = { ...wireResponse() }
      delete value[key]
      expect(check(value).ok).toBe(false)
    },
  )

  it.each(Object.keys(wireItem()))('rejects an item without %s', (key) => {
    const item: Record<string, unknown> = { ...wireItem() }
    delete item[key]
    expect(check({ ...wireResponse(), items: [item] }).ok).toBe(false)
  })

  it.each<[keyof WireItem, unknown]>([
    ['spoken_text', ''],
    ['phrase', ' - '],
    ['phrase', 7],
    ['quantity', 0],
    ['quantity', -2],
    ['quantity', '2'],
    ['quantity', Number.POSITIVE_INFINITY],
    ['unit', 'kilo'],
    ['count', 0],
    ['price_rupees', -10],
    ['price_rupees', 0.001],
    ['matched_product_id', 5],
    ['matched_product_id', ''],
    ['confidence', 1.2],
    ['confidence', -0.1],
    ['confidence', null],
  ])('rejects %s = %j', (key, bad) => {
    expect(check(withItem({ [key]: bad }))).toMatchObject({
      ok: false,
      problem: expect.stringContaining(key),
    })
  })

  it('allows a separate count only beside a weight or volume', () => {
    expect(check(withItem({ count: 2 })).ok).toBe(true)
    expect(check(withItem({ count: 2, unit: 'packet' })).ok).toBe(false)
    expect(check(withItem({ count: 2, quantity: null })).ok).toBe(false)
  })

  it.each(['add_items', 'remove_item', 'change_quantity', 'new_product'] as const)(
    'rejects %s without items',
    (intent) => {
      expect(check(wireResponse({ intent, items: [] })).ok).toBe(false)
    },
  )

  it('rejects the answer intent without an answer', () => {
    expect(check(wireResponse({ intent: 'answer', items: [] })).ok).toBe(false)
  })

  it('rejects a bad answer, customer or removal reason', () => {
    for (const bad of [
      { answer: { text: '', yes_no: null } },
      { answer: { text: 'haan', yes_no: 'maybe' } },
      { customer: { name: 1, phone: null } },
      { customer: null },
      { removal_reason: 'too_costly' },
    ]) {
      expect(check({ ...wireResponse(), ...bad }).ok, JSON.stringify(bad)).toBe(false)
    }
  })

  describe('verbatim answers', () => {
    const answer = (text: string, transcript: string) =>
      check(
        wireResponse({ intent: 'answer', items: [], answer: { text, yes_no: null } }),
        transcript,
      )

    it.each([
      ['a translated answer', 'yes', 'हाँ'],
      ['a transliterated answer', 'गोल्ड', 'Gold'],
      ['an invented answer', 'Station Road', 'Gandhi Nagar wale'],
      ['a corrected spelling', 'haan', 'han'],
      ['added words', 'Safola Gold', 'Gold'],
      ['part of a word', 'Gol', 'Gold'],
      ['words that were not next to each other', 'Station Road', 'Station wali Road'],
    ])('rejects %s', (_label, text, transcript) => {
      expect(answer(text, transcript)).toMatchObject({
        ok: false,
        problem: expect.stringContaining('answer.text: not verbatim'),
      })
    })

    it.each([
      ['the whole reply', 'Gold', 'Gold'],
      ['words from a longer reply', 'Station Road', 'Station Road wale'],
      ['different case and punctuation', 'station road', 'Station Road!'],
      ['native script', 'हाँ', 'हाँ'],
    ])('accepts %s', (_label, text, transcript) => {
      expect(answer(text, transcript)).toMatchObject({ ok: true })
    })

    it('checks an answer sent with any other intent too', () => {
      const value = wireResponse({ answer: { text: 'Gold', yes_no: null } })

      expect(check(value).ok).toBe(false)
    })
  })

  describe('verbatim extraction', () => {
    it.each([
      ['a translated phrase', { phrase: 'sugar' }],
      ['a transliterated phrase', { phrase: 'चीनी' }],
      ['a corrected spelling', { phrase: 'cheeni' }],
      ['part of a word', { phrase: 'chin' }],
      ['an invented segment', { spoken_text: 'ek kilo namak', phrase: 'namak' }],
      ['a phrase outside its segment', { spoken_text: 'ek kilo' }],
    ])('rejects %s', (_label, overrides) => {
      expect(check(withItem(overrides))).toMatchObject({
        ok: false,
        problem: expect.stringContaining('verbatim'),
      })
    })

    it('ignores case and punctuation', () => {
      const value = withItem({ spoken_text: 'do parle g', phrase: 'parle g' })

      expect(check(value, 'Do Parle-G!').ok).toBe(true)
    })
  })
})
