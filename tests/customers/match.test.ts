import { describe, expect, it } from 'vitest'
import { nameKey, sameName, searchCustomers } from '../../src/customers/match'
import type { Customer } from '../../src/customers/types'

const customer = (name: string, phone: string, pehchaan: string | null = null): Customer => ({
  name,
  phone,
  pehchaan,
  lastUsed: 0,
})

const STATION = customer('Sharma ji', '919000000001', 'Station Road')
const GANDHI = customer('Sharma', '919000000002', 'Gandhi Nagar')
const VERMA = customer('Anita Verma', '919000000003')
const HINDI = customer('गुप्ता जी', '919000000004', 'स्टेशन रोड')
const ALL = [STATION, GANDHI, VERMA, HINDI]

describe('names that clash', () => {
  it.each([
    ['Sharma', 'Sharma ji'],
    ['sharma  JI', 'Sharma'],
    [' Sharma-ji ', 'SHARMA'],
    ['गुप्ता', 'गुप्ता जी'],
  ])('treats %j and %j as one name', (first, second) => {
    expect(nameKey(first)).toBe(nameKey(second))
  })

  it.each([
    ['Sharma', 'Verma'],
    ['Sharmaji', 'Sharma'],
    ['Balaji', 'Bala'],
    ['Anita Verma', 'Verma'],
    // Only a trailing word is a title.
    ['Ji Singh', 'Singh'],
  ])('keeps %j and %j apart', (first, second) => {
    expect(nameKey(first)).not.toBe(nameKey(second))
  })

  it('keeps a name that is only the title', () => {
    expect(nameKey('Ji')).toBe('ji')
  })

  it('finds everyone with the name', () => {
    expect(sameName(ALL, 'sharma ji')).toEqual([STATION, GANDHI])
    expect(sameName(ALL, 'Gupta')).toEqual([])
    expect(sameName(ALL, '  ')).toEqual([])
  })
})

describe('searching saved customers', () => {
  const find = (query: string) => searchCustomers(ALL, query)

  it.each(['', '   ', '-'])('finds nobody for %j', (query) => {
    expect(find(query)).toEqual([])
  })

  it.each(['Sharma', 'shar', 'SHARMA JI', 'sharma ji'])('finds both Sharmas for %j', (query) => {
    expect(find(query)).toEqual([STATION, GANDHI])
  })

  it.each([
    ['station', [STATION]],
    ['Gandhi Nagar', [GANDHI]],
    ['sharma gandhi', [GANDHI]],
    ['verma', [VERMA]],
    ['anita', [VERMA]],
  ])('finds by the words of %j', (query, expected) => {
    expect(find(query)).toEqual(expected)
  })

  it.each(['गुप्ता', 'स्टेशन रोड', 'गुप्ता जी'])('finds native script as saved: %j', (query) => {
    expect(find(query)).toEqual([HINDI])
  })

  it('matches only the start of a word', () => {
    expect(find('arma')).toEqual([])
    expect(find('road verma')).toEqual([])
  })

  it('finds four or more digits of the number', () => {
    expect(find('0003')).toEqual([VERMA])
    expect(find('90000 00002')).toEqual([GANDHI])
    expect(find('003')).toEqual([])
  })

  it('does not search the country code', () => {
    expect(find('9190')).toEqual([])
  })
})
