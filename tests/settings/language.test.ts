/** The two language settings. They are separate, and each is kept across reloads. */
import { afterEach, describe, expect, it, vi } from 'vitest'

const UI_KEY = 'bolke-order.uiLang'
const SHOP_KEY = 'bolke-order.shopLang'

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  }
}

/** The module reads storage when it loads, so loading it again is a reload. */
async function load() {
  vi.resetModules()
  return import('../../src/settings/language')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('defaults', () => {
  it('shows English and listens for Hindi', async () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const settings = await load()

    expect(settings.uiLang()).toBe('en')
    expect(settings.shopLang()).toBe('hi')
  })
})

describe('the two settings are separate', () => {
  it('changes only the screen language', async () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    const settings = await load()

    settings.setUiLang('ta')

    expect(settings.uiLang()).toBe('ta')
    expect(settings.shopLang()).toBe('hi')
    expect(Object.fromEntries(storage.values)).toEqual({ [UI_KEY]: 'ta' })
  })

  it('changes only the speech language', async () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    const settings = await load()

    settings.setShopLang('or')

    expect(settings.shopLang()).toBe('or')
    expect(settings.uiLang()).toBe('en')
    expect(Object.fromEntries(storage.values)).toEqual({ [SHOP_KEY]: 'or' })
  })
})

describe('across a reload', () => {
  it('restores both choices', async () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const before = await load()
    before.setUiLang('bn')
    before.setShopLang('ml')

    const after = await load()

    expect(after.uiLang()).toBe('bn')
    expect(after.shopLang()).toBe('ml')
  })

  it('never fills one from the other', async () => {
    vi.stubGlobal('localStorage', memoryStorage({ [UI_KEY]: 'gu' }))
    const uiOnly = await load()
    expect([uiOnly.uiLang(), uiOnly.shopLang()]).toEqual(['gu', 'hi'])

    vi.stubGlobal('localStorage', memoryStorage({ [SHOP_KEY]: 'gu' }))
    const shopOnly = await load()
    expect([shopOnly.uiLang(), shopOnly.shopLang()]).toEqual(['en', 'gu'])
  })

  it('ignores a stored value that is not a language', async () => {
    vi.stubGlobal('localStorage', memoryStorage({ [UI_KEY]: 'fr', [SHOP_KEY]: '' }))
    const settings = await load()

    expect(settings.uiLang()).toBe('en')
    expect(settings.shopLang()).toBe('hi')
  })
})

describe('when storage cannot be used', () => {
  it('still switches if reading and writing throw', async () => {
    const blocked = () => {
      throw new Error('SecurityError')
    }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    const settings = await load()

    expect(settings.uiLang()).toBe('en')
    settings.setUiLang('kn')
    settings.setShopLang('te')

    expect([settings.uiLang(), settings.shopLang()]).toEqual(['kn', 'te'])
  })

  it('works with no storage at all', async () => {
    vi.stubGlobal('localStorage', undefined)
    const settings = await load()

    settings.setUiLang('pa')

    expect(settings.uiLang()).toBe('pa')
  })
})

describe('listeners', () => {
  it('are told of a change, and can leave', async () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const settings = await load()
    const listener = vi.fn()
    const leave = settings.subscribe(listener)

    settings.setUiLang('mr')
    settings.setShopLang('mr')
    expect(listener).toHaveBeenCalledTimes(2)

    leave()
    settings.setUiLang('en')
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
