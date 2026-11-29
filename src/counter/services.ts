/** What the screen needs from outside, so that tests can pass fixed versions. */
import type { CatalogueRepository } from '../catalogue/repository'
import type { ParseRequest, ParseResult } from '../parser/contract'

export interface Services {
  parseOrder: (input: ParseRequest) => Promise<ParseResult>
  repository: Pick<CatalogueRepository, 'findByAlias' | 'recordSelection' | 'recordRemoval'>
}
