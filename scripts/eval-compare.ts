/** The parts of the live evaluation that can be tested without a model. */
import type { ParsedItem } from '../src/parser/contract'
import type { ExpectedItem, UtteranceCase } from '../tests/parser/helpers'

/**
 * `only` is a comma-separated list of parts of case names. Cases that expect an
 * error use a deliberately bad reply, so a live model has nothing to match. A
 * term matching nothing throws: it must never count as a pass.
 */
export function selectCases(cases: readonly UtteranceCase[], only: string): UtteranceCase[] {
  const runnable = cases.filter((test) => !test.expected.error)
  const terms = only
    .split(',')
    .map((term) => term.trim())
    .filter((term) => term !== '')
  const unmatched =
    only === ''
      ? []
      : terms.length === 0
        ? [only]
        : terms.filter((term) => !runnable.some((test) => test.name.includes(term)))
  const selected =
    only === ''
      ? runnable
      : runnable.filter((test) => terms.some((term) => test.name.includes(term)))
  if (unmatched.length > 0 || selected.length === 0) {
    throw new Error(
      `EVAL_ONLY="${unmatched.join(',') || only}" matched no cases. It matches case names, and is case-sensitive.`,
    )
  }
  return selected
}

/** Differences that decide whether the owner is asked about an item. */
export function safeguardDifferences(
  want: ExpectedItem,
  got: ParsedItem | undefined,
  reasons: readonly string[] | undefined,
): string[] {
  const problems: string[] = []
  const compare = (label: string, actual: unknown, expected: unknown) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      problems.push(`${label}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`)
    }
  }

  compare('countUnit', got?.countUnit, want.countUnit)

  if (want.confirmReasons) {
    // The model's own confidence score varies, so unit tests with fixed replies
    // cover `low_confidence` instead.
    const stable = (list: readonly string[] | undefined) =>
      list?.filter((reason) => reason !== 'low_confidence')
    compare('confirmReasons', stable(reasons), stable(want.confirmReasons))
  }

  return problems
}
