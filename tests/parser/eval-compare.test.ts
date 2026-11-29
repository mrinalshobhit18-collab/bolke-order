import { describe, expect, it } from 'vitest'
import { safeguardDifferences, selectCases } from '../../scripts/eval-compare'
import type { ParsedItem } from '../../src/parser/contract'
import { loadUtterances, type ExpectedItem } from './helpers'

const want: ExpectedItem = {
  phrase: 'pencil',
  measure: null,
  count: 6,
  countUnit: 'piece',
  status: 'unique',
  confirmReasons: ['unclear_quantity'],
}

const got = (overrides: Partial<ParsedItem> = {}): ParsedItem => ({
  spokenText: 'chhe piece pencil',
  phrase: 'pencil',
  measure: null,
  count: 6,
  countUnit: 'piece',
  unrecognizedUnit: false,
  pricePaise: null,
  confidence: 0.95,
  proposal: null,
  ...overrides,
})

describe('live evaluation: case selection', () => {
  const cases = loadUtterances()

  it('selects by name and leaves out cases that expect an error', () => {
    expect(selectCases(cases, 'multi-piece')).toHaveLength(3)
    expect(selectCases(cases, '').every((test) => !test.expected.error)).toBe(true)
  })

  it('accepts a comma-separated list, without repeating a case', () => {
    const names = selectCases(cases, ' multi-piece, change-quantity,,dozen ').map((c) => c.name)

    expect(names).toEqual([
      'change-quantity',
      'dozen',
      'multi-piece-pack-bare-count',
      'multi-piece-pack-dozen',
      'multi-piece-pack-six-pieces',
    ])
  })

  it('fails if any term in a list matches nothing', () => {
    expect(() => selectCases(cases, 'change-quantity,pencil')).toThrow(
      'EVAL_ONLY="pencil" matched no cases',
    )
  })

  it('does not treat a list of only commas as "run everything"', () => {
    expect(() => selectCases(cases, ' , ')).toThrow('matched no cases')
  })

  it.each(['pencil', 'MULTI-PIECE', 'answer-translated'])(
    'fails when %j matches no case',
    (only) => {
      expect(() => selectCases(cases, only)).toThrow(`EVAL_ONLY="${only}" matched no cases`)
    },
  )
})

describe('live evaluation: safeguards', () => {
  it('accepts a matching item', () => {
    expect(safeguardDifferences(want, got(), ['unclear_quantity'])).toEqual([])
  })

  it('reports a dropped unit even though the count matches', () => {
    const problems = safeguardDifferences(want, got({ countUnit: null }), [])

    expect(problems).toEqual([
      expect.stringContaining('countUnit'),
      expect.stringContaining('confirmReasons'),
    ])
  })

  it('reports a missing item', () => {
    expect(safeguardDifferences(want, undefined, undefined)).toHaveLength(2)
  })

  it('does not compare reasons for an item that is not looked up', () => {
    const unresolved = { ...want, status: undefined, confirmReasons: undefined }

    expect(safeguardDifferences(unresolved, got(), undefined)).toEqual([])
  })

  it.each([0.1, 0.65, 0.95])('ignores low_confidence either way at %d', (confidence) => {
    const unsure = { ...want, confirmReasons: ['unclear_quantity', 'low_confidence'] }

    expect(safeguardDifferences(want, got({ confidence }), unsure.confirmReasons)).toEqual([])
    expect(safeguardDifferences(unsure, got({ confidence }), ['unclear_quantity'])).toEqual([])
  })

  it.each(['not_unique', 'unclear_quantity', 'unrecognized_unit', 'unusual_quantity'])(
    'still compares %s',
    (reason) => {
      const expected = { ...want, confirmReasons: [reason] }

      expect(safeguardDifferences(expected, got({ confidence: 0.7 }), [])).toHaveLength(1)
    },
  )
})
