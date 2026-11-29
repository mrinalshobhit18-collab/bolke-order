/** Opens the on-device catalogue once, and keeps it up to date. */
import { CatalogueDB } from '../catalogue/db'
import { createRepository } from '../catalogue/repository'
import { syncSeedCatalogue } from '../catalogue/seeding'
import { parseOrder } from '../parser/parser'
import { createSpeech } from '../speech/speech'
import type { Services } from './services'

let opening: Promise<Services> | null = null

async function open(): Promise<Services> {
  const db = new CatalogueDB()
  await syncSeedCatalogue(db)
  return {
    parseOrder: (input) => parseOrder(input),
    speech: createSpeech(),
    repository: createRepository(db),
  }
}

export function openServices(): Promise<Services> {
  opening ??= open()
  return opening
}
