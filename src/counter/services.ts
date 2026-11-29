/** What the screen needs from outside, so that tests can pass fixed versions. */
import type { CatalogueRepository } from '../catalogue/repository'
import type { CustomerRepository } from '../customers/repository'
import type { ParseRequest, ParseResult } from '../parser/contract'
import type { SpeechToText } from '../speech/speech'

export interface Services {
  parseOrder: (input: ParseRequest) => Promise<ParseResult>
  speech: SpeechToText
  repository: Pick<CatalogueRepository, 'findByAlias' | 'recordSelection' | 'recordRemoval'>
  customers: CustomerRepository
}
