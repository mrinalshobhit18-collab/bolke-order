// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import bn from '../../src/i18n/bn.json'
import en from '../../src/i18n/en.json'
import hi from '../../src/i18n/hi.json'
import ta from '../../src/i18n/ta.json'
import type { ParseRequest, ParseResult } from '../../src/parser/contract'
import { setShopLang, setUiLang, shopLang, uiLang } from '../../src/settings/language'
import { LANG_CODES } from '../../src/shared/languages'
import type { StartResult, TranscribeResult } from '../../src/speech/speech'
import { ITEMS, order } from '../order/fixtures'
import { findCard, ok, start, total } from './helpers'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  act(() => {
    setUiLang('en')
    setShopLang('hi')
  })
  localStorage.clear()
})

type Screen = Awaited<ReturnType<typeof start>>
type Dictionary = typeof en

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const picker = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name })
const screenPicker = (words: Dictionary = en) => picker(words['language.ui'])
const speechPicker = (words: Dictionary = en) => picker(words['language.shop'])
const preview = () => screen.getByTestId('parchi-preview').textContent ?? ''
const sugarCards = () => screen.queryAllByRole('listitem')

async function speak(app: Screen) {
  await app.user.click(button(en['voice.start']))
  await app.user.click(await screen.findByRole('button', { name: /tap to stop/ }))
}

/** The fake parser answers in the language it was asked in, as the real one does. */
function parserEchoesLanguage(app: Screen, items: (typeof ITEMS)[keyof typeof ITEMS][]) {
  app.parseOrder.mockImplementation(async ({ lang }: ParseRequest): Promise<ParseResult> => ({
    ok: true,
    order: { ...order(items), lang },
  }))
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('the two pickers', () => {
  it('open as an English screen with Hindi speech', async () => {
    await start({})

    expect(screenPicker().value).toBe('en')
    expect(speechPicker().value).toBe('hi')
    expect(document.documentElement.lang).toBe('en')
    expect(button('Speak the order')).toBeTruthy()
  })

  it('name every language in its own script', async () => {
    await start({})

    for (const element of [screenPicker(), speechPicker()]) {
      const options = [...element.options]
      expect(options.map((option) => option.value)).toEqual([...LANG_CODES])
      expect(options.map((option) => option.text)).toEqual(
        expect.arrayContaining(['हिन्दी', 'বাংলা', 'தமிழ்', 'ଓଡ଼ିଆ', 'English']),
      )
    }
  })
})

describe('changing the screen language', () => {
  it('changes the text and the product names, and keeps the order', async () => {
    const app = await start({ x: [ITEMS.sugar1kg, ITEMS.parle2] })
    await app.type('x')
    await findCard('Sugar')
    await app.user.click(button(en['tabs.new']))
    await app.user.click(screen.getByRole('tab', { name: /^Parchi 1/ }))

    await app.user.selectOptions(screenPicker(), 'hi')

    expect(button(hi['input.add'])).toBeTruthy()
    expect((await findCard('चीनी')).dataset.status).toBe('accepted')
    expect(sugarCards()).toHaveLength(2)
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    expect(total()).toBe('₹65')
    expect(document.documentElement.lang).toBe('hi')
  })

  it('changes an open parchi, and keeps its time', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    await app.type('x')
    await findCard('Sugar')
    await app.user.click(button(en['parchi.send']))
    expect(preview()).toContain('1. Sugar\n   1 kg - ₹45')

    await app.user.selectOptions(screenPicker(), 'ta')

    expect(preview()).toContain('1. சர்க்கரை\n   1 கிலோ - ₹45')
    expect(preview()).toContain(ta['parchi.footer'])
    const sent = screen.getByRole<HTMLAnchorElement>('link', { name: ta['parchi.open'] })
    expect(decodeURIComponent(sent.href.split('?text=')[1]!)).toBe(preview())
    expect(document.querySelector('.print-sheet')?.textContent).toContain(ta['parchi.footer'])

    await app.user.selectOptions(screenPicker(ta), 'en')
    expect(preview()).toContain('List prepared by the shop')
  })

  it('translates a customer error that is already on screen', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    await app.type('x')
    await findCard('Sugar')
    await app.user.click(button(en['parchi.send']))
    await app.user.type(screen.getByRole('textbox', { name: /Customer phone/ }), '9876543210')
    await app.user.click(await screen.findByRole('button', { name: en['customer.offer'] }))
    await app.user.click(button(en['customer.save']))
    expect((await screen.findByRole('alert')).textContent).toBe(en['customer.error.blank_name'])

    await app.user.selectOptions(screenPicker(), 'bn')

    expect(screen.getByRole('alert').textContent).toBe(bn['customer.error.blank_name'])
  })

  it.each(LANG_CODES)('to %s leaves speech and the parser in Hindi', async (lang) => {
    const app = await start({ 'ek kilo chini': [ITEMS.sugar1kg] })
    app.voice.hears('ek kilo chini')

    // Spoken first, while the mic button still has its English name.
    act(() => setUiLang(lang))
    await app.user.click(document.querySelector<HTMLButtonElement>('button.mic')!)
    await waitFor(() =>
      expect(document.querySelector('button.mic.recording')).toBeTruthy(),
    )
    await app.user.click(document.querySelector<HTMLButtonElement>('button.mic')!)

    await waitFor(() => expect(sugarCards()).toHaveLength(1))
    expect(app.voice.start).toHaveBeenCalledWith(expect.objectContaining({ lang: 'hi' }))
    expect(app.parseOrder).toHaveBeenCalledWith({ text: 'ek kilo chini', lang: 'hi' })
    expect(shopLang()).toBe('hi')
  })
})

describe('changing the speech language', () => {
  it.each(['or', 'ta'] as const)('to %s reaches speech and the parser', async (lang) => {
    const app = await start({ 'ek kilo chini': [ITEMS.sugar1kg] })
    app.voice.hears('ek kilo chini')

    await app.user.selectOptions(speechPicker(), lang)
    await speak(app)

    await findCard('Sugar')
    expect(app.voice.start).toHaveBeenCalledWith(expect.objectContaining({ lang }))
    expect(app.parseOrder).toHaveBeenCalledWith({ text: 'ek kilo chini', lang })
  })

  it('reaches the parser for a typed order too', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })

    await app.user.selectOptions(speechPicker(), 'kn')
    await app.type('x')

    await findCard('Sugar')
    expect(app.parseOrder).toHaveBeenCalledWith({ text: 'x', lang: 'kn' })
  })

  it('changes nothing else on screen', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    await app.type('x')
    await findCard('Sugar')
    // Without the pickers, whose selected option is meant to change.
    const shown = () =>
      [...document.querySelectorAll('header, .voice, .order-input, .lines, .send')]
        .map((element) => element.textContent)
        .join('|')
    const before = shown()

    await app.user.selectOptions(speechPicker(), 'ta')

    expect(shown()).toBe(before)
    expect(uiLang()).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(screenPicker().value).toBe('en')
  })

  it('keeps the language a question was spoken in', async () => {
    const app = await start({})
    parserEchoesLanguage(app, [ITEMS.safola2l])
    await app.type('first')
    await screen.findByRole('button', { name: /Safola Gold/ })

    await app.user.selectOptions(speechPicker(), 'ta')
    await app.user.click(button(/Safola Gold/))

    await waitFor(() => expect(app.recordSelection).toHaveBeenCalledTimes(1))
    expect(app.recordSelection).toHaveBeenLastCalledWith(
      expect.objectContaining({ lang: 'hi' }),
    )
  })

  it('saves a new order’s choice under the new language', async () => {
    const app = await start({})
    parserEchoesLanguage(app, [ITEMS.safola2l])

    await app.user.selectOptions(speechPicker(), 'ta')
    await app.type('second')
    await app.user.click(await screen.findByRole('button', { name: /Safola Gold/ }))

    await waitFor(() => expect(app.recordSelection).toHaveBeenCalledTimes(1))
    expect(app.recordSelection).toHaveBeenLastCalledWith(
      expect.objectContaining({ lang: 'ta' }),
    )
  })
})

describe('while an utterance is in progress', () => {
  it('locks the speech language, and never the screen language', async () => {
    const parsing = deferred<ParseResult>()
    const app = await start({ words: () => parsing.promise })
    const opening = deferred<StartResult>()
    const writing = deferred<TranscribeResult>()
    const locked = () => {
      expect(speechPicker().disabled).toBe(true)
      expect(screenPicker().disabled).toBe(false)
    }
    app.voice.start.mockImplementationOnce(() => opening.promise)

    await app.user.click(button(en['voice.start']))
    locked()

    await act(async () =>
      opening.resolve({
        ok: true,
        recording: { stop: () => writing.promise, cancel: () => {} },
      }),
    )
    locked()

    await app.user.click(button(/tap to stop/))
    locked()

    await act(async () => writing.resolve({ ok: true, transcript: 'words' }))
    await waitFor(() => expect(app.parseOrder).toHaveBeenCalled())
    locked()

    await act(async () => parsing.resolve(ok([ITEMS.sugar1kg])))
    await findCard('Sugar')
    expect(speechPicker().disabled).toBe(false)
  })

  it('locks it while another tab is parsing', async () => {
    const parsing = deferred<ParseResult>()
    const app = await start({ x: () => parsing.promise })
    await app.type('x')

    await app.user.click(button(en['tabs.new']))

    expect(speechPicker().disabled).toBe(true)
    await act(async () => parsing.resolve(ok([ITEMS.sugar1kg])))
    await waitFor(() => expect(speechPicker().disabled).toBe(false))
  })
})

describe('after a reload', () => {
  it('restores both choices', async () => {
    const app = await start({})
    await app.user.selectOptions(screenPicker(), 'hi')
    await app.user.selectOptions(speechPicker(hi), 'bn')
    cleanup()

    // Loading the modules again reads storage again, as a new page does.
    vi.resetModules()
    const { default: App } = await import('../../src/App')
    const { speech } = app.voice
    const services = {
      parseOrder: app.parseOrder,
      repository: app.repository,
      customers: app.customers,
      speech,
    }
    render(<App services={services} />)

    expect(screenPicker(hi).value).toBe('hi')
    expect(speechPicker(hi).value).toBe('bn')
    expect(button(hi['input.add'])).toBeTruthy()
  })
})
