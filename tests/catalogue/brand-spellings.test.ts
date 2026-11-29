/**
 * Spellings that speech-to-text may write for a seed brand. Sarvam wrote
 * "Saffola" in a live check. The others are likely variants, not observed ones.
 * Each row lists every product that may match, so that an alias cannot spread.
 */
import { describe, expect, it } from 'vitest'
import { CatalogueDB } from '../../src/catalogue/db'
import { createRepository } from '../../src/catalogue/repository'
import { SEED_PRODUCTS } from '../../src/catalogue/seed/products'
import { syncSeedCatalogue } from '../../src/catalogue/seeding'
import type { LookupResult } from '../../src/catalogue/types'
import { freshName, setup, variantIds } from './helpers'

const productIds = (result: LookupResult) =>
  [...new Set(variantIds(result).map((id) => id.split('--')[0]))].sort()

const SAFOLA = ['safola-gold', 'safola-total']

const SPELLINGS: ReadonlyArray<[string[], string[]]> = [
  [SAFOLA, ['Saffola', 'सफोला', 'सैफोला', 'सफ़ोला', 'सैफ़ोला', 'साफोला']],
  [
    ['safola-gold'],
    ['Saffola Gold', 'सफोला गोल्ड', 'सैफोला गोल्ड', 'सफ़ोला गोल्ड', 'सैफ़ोला गोल्ड'],
  ],
  [['safola-total'], ['Saffola Total', 'सफोला टोटल', 'सैफोला टोटल', 'सफ़ोला टोटल']],
  [
    ['aashirvaad-atta'],
    ['Aashirwad', 'Ashirvad', 'Ashirwad', 'Aashirvad Atta', 'Aashirwad Atta', 'आशिर्वाद'],
  ],
  [['aashirvaad-atta'], ['आशिर्वाद आटा']],
  [['parle-g'], ['ParleG', 'Parleji', 'पार्ले-जी', 'पारलेजी', 'पार्लेजी']],
  [['maggi'], ['Maggie', 'Magi', 'मेगी', 'मैग्गी']],
  [['good-day'], ['Goodday', 'गुडडे', 'Britania Good Day']],
  [['marie-gold'], ['Mari Gold', 'मारी गोल्ड', 'Britania Marie Gold']],
  [['nescafe-classic'], ['Nescafé', 'Nescafe Classic', 'Nes Cafe', 'नेसकैफे', 'नेस्कैफ़े']],
  [['red-label'], ['Redlabel', 'रेडलेबल']],
  [['amul-ghee'], ['Amool Ghee', 'अमुल घी']],
  [['amul-butter'], ['Amool Butter', 'अमुल बटर']],
  [['fortune-sunflower'], ['फॉर्चून सूरजमुखी तेल']],
  [['fortune-mustard'], ['फॉर्चून सरसों तेल']],
  [['lifebuoy-soap'], ['Lifeboy', 'Life Buoy', 'लाइफ बॉय']],
  [['dettol-liquid'], ['Detol', 'डेटोल', 'डिटॉल']],
  [['colgate'], ['कॉलगेट']],
  [['clinic-plus'], ['Clinicplus', 'क्लीनिक प्लस']],
  [['parachute-oil'], ['पेराशूट', 'पैराशुट']],
  [['surf-excel'], ['Surf Excell', 'Surf Exel', 'Surfexcel', 'सर्फ एक्सल']],
  [['wheel-powder'], ['व्हिल']],
]

const CASES = SPELLINGS.flatMap(([ids, phrases]) =>
  phrases.map((phrase): [string, string[]] => [phrase, ids]),
)

describe('brand spellings from speech', () => {
  it.each(CASES)('matches %s', async (phrase, ids) => {
    const { repository } = await setup()

    expect(productIds(await repository.findByAlias({ phrase }))).toEqual(ids)
  })

  it('reaches a phone that already has the first catalogue', async () => {
    const db = new CatalogueDB(freshName())
    const withoutNewAliases = SEED_PRODUCTS.map((product) =>
      product.id === 'safola-gold'
        ? { ...product, aliases: { ...product.aliases, en: ['Safola Gold'] } }
        : product,
    )
    await syncSeedCatalogue(db, withoutNewAliases, 1)

    await syncSeedCatalogue(db)

    const result = await createRepository(db).findByAlias({ phrase: 'Saffola Gold' })
    expect(productIds(result)).toEqual(['safola-gold'])
  })
})
