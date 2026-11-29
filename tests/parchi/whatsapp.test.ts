import { describe, expect, it } from 'vitest'
import { readPhone, whatsappLink } from '../../src/parchi/whatsapp'

describe('the phone field', () => {
  it.each(['', '   '])('is empty for %j', (typed) => {
    expect(readPhone(typed)).toEqual({ kind: 'empty' })
  })

  it.each([
    ['9876543210', '919876543210'],
    ['98765 43210', '919876543210'],
    [' 98765-43210 ', '919876543210'],
    ['98765.43210', '919876543210'],
    ['098765 43210', '919876543210'],
    ['+91 98765-43210', '919876543210'],
    ['(+91) 98765 43210', '919876543210'],
    ['919876543210', '919876543210'],
    ['6000000000', '916000000000'],
    // Ten digits that happen to start with 91 are a local number.
    ['9123456789', '919123456789'],
    ['919123456789', '919123456789'],
  ])('reads %j', (typed, number) => {
    expect(readPhone(typed)).toEqual({ kind: 'valid', number })
  })

  it.each([
    '98765',
    '987654321',
    '98765432100',
    '5876543210',
    '1234567890',
    '+9876543210',
    '+9123456789',
    '+1 415 555 0100',
    '+44 7700 900123',
    '0091 98765 43210',
    '+091 98765 43210',
    '98765+43210',
    '98765abc10',
    '9876543210x',
    '98765/43210',
    '९८७६५४३२१०',
    '()',
    '-',
  ])('rejects %j', (typed) => {
    expect(readPhone(typed)).toEqual({ kind: 'invalid' })
  })
})

describe('the wa.me link', () => {
  it('goes to the number when there is one', () => {
    expect(whatsappLink('Total: ₹65', '919876543210')).toBe(
      'https://wa.me/919876543210?text=Total%3A%20%E2%82%B965',
    )
  })

  it('lets WhatsApp pick the contact when there is none', () => {
    expect(whatsappLink('a\nb', null)).toBe('https://wa.me/?text=a%0Ab')
  })

  it.each([
    'Sugar & Salt = 2 # 1?',
    '100% atta + ghee\n2 × 1 kg - ₹1,35,000',
    'चीनी  সাখর சர்க்கரை 🙂',
    'a&text=b&phone=1 /../ *bold* _x_ ~y~ "q" \'r\'',
  ])('carries %j unchanged', (text) => {
    for (const number of [null, '919876543210']) {
      const link = whatsappLink(text, number)
      const url = new URL(link)

      expect(url.origin).toBe('https://wa.me')
      expect(url.pathname).toBe(`/${number ?? ''}`)
      expect([...url.searchParams.keys()]).toEqual(['text'])
      expect(url.hash).toBe('')
      expect(decodeURIComponent(link.slice(link.indexOf('?text=') + 6))).toBe(text)
    }
  })
})
