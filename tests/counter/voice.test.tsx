// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Intent, ParseResult } from '../../src/parser/contract'
import type { SpeechError } from '../../src/speech/contract'
import type { StartResult, TranscribeResult } from '../../src/speech/speech'
import { ITEMS, order } from '../order/fixtures'
import { card, findCard, inCard, ok, start, total } from './helpers'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

type Screen = Awaited<ReturnType<typeof start>>

const box = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Type the order' })
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const tab = (number: number) => screen.getByRole('tab', { name: new RegExp(`^Parchi ${number}`) })
const mic = () => button('Speak the order')
const stopButton = () => screen.findByRole<HTMLButtonElement>('button', { name: /tap to stop/ })
const heard = () => screen.queryByTestId('heard')?.textContent ?? null

async function speak(app: Screen) {
  await app.user.click(mic())
  await app.user.click(await stopButton())
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { reply: () => promise, resolve }
}

const sttError = (error: SpeechError): TranscribeResult => ({ ok: false, error })

const NO_SPEECH = 'No speech was heard. Try again, closer to the phone.'

describe('speaking an order', () => {
  it('turns speech into cards through the same parser', async () => {
    const app = await start({ 'ek kilo chini': [ITEMS.sugar1kg] })
    app.voice.hears('ek kilo chini')

    await speak(app)

    expect((await findCard('Sugar')).dataset.status).toBe('accepted')
    expect(app.parseOrder).toHaveBeenCalledWith({ text: 'ek kilo chini', lang: 'hi' })
    expect(app.voice.start).toHaveBeenCalledWith(expect.objectContaining({ lang: 'hi' }))
    expect(heard()).toBe('Heard: ek kilo chini')
    expect(box().value).toBe('')
    expect(total()).toBe('₹45')
    expect(mic().disabled).toBe(false)
  })

  it('adds to the parchi with each recording', async () => {
    const app = await start({ one: [ITEMS.sugar1kg], two: [ITEMS.parle2] })
    app.voice.hears('one', 'two')

    await speak(app)
    await findCard('Sugar')
    await speak(app)
    await findCard('Parle-G')

    expect(total()).toBe('₹65')
    expect(heard()).toBe('Heard: two')
  })

  it('still asks about a flagged quantity', async () => {
    const app = await start({ x: [ITEMS.sugarNumberMissed] })
    app.voice.hears('x')

    await speak(app)

    expect((await findCard('chini')).dataset.status).toBe('pending')
    expect(inCard('chini').getByRole<HTMLInputElement>('textbox', { name: 'Amount' }).value).toBe(
      '',
    )
    expect(total()).toBe('₹0')
  })

  it('starts the servers early when the mic opens', async () => {
    const app = await start({})

    await app.user.click(mic())

    expect(app.voice.warmUp).toHaveBeenCalledOnce()
    expect(app.parseOrder).not.toHaveBeenCalled()
  })

  it('holds the text box while listening and while writing it down', async () => {
    const slow = deferred<TranscribeResult>()
    const app = await start({ x: [ITEMS.sugar1kg] })
    app.voice.hears(slow.reply)
    await app.user.type(box(), 'half typed')

    await app.user.click(mic())
    const stop = await stopButton()
    expect(box().disabled).toBe(true)
    expect(button('Add items').disabled).toBe(true)

    await app.user.click(stop)
    expect(button('Writing it down…').disabled).toBe(true)
    expect(box().disabled).toBe(true)

    await act(async () => slow.resolve({ ok: true, transcript: 'x' }))
    await findCard('Sugar')
    expect(box().disabled).toBe(false)
  })

  it('stops once when the button is tapped twice', async () => {
    const slow = deferred<TranscribeResult>()
    const app = await start({ x: [ITEMS.sugar1kg] })
    app.voice.hears(slow.reply)

    await app.user.click(mic())
    await app.user.dblClick(await stopButton())
    await act(async () => slow.resolve({ ok: true, transcript: 'x' }))
    await findCard('Sugar')

    expect(app.voice.start).toHaveBeenCalledOnce()
    expect(app.parseOrder).toHaveBeenCalledOnce()
  })

  it('says when the time limit stopped the recording', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    app.voice.hears('x')
    await app.user.click(mic())
    await stopButton()

    await act(async () => app.voice.recordings[0]?.options.onLimit())

    await findCard('Sugar')
    expect(
      screen.getByText('Stopped at the 30-second limit. Tap the mic again to add more.'),
    ).toBeTruthy()
  })

  it('disables the mic while the parchi is being read', async () => {
    const slow = deferred<ParseResult>()
    const app = await start({ slow: slow.reply })
    app.voice.hears('slow')

    await speak(app)

    await waitFor(() => expect(button('Reading…')).toBeTruthy())
    expect(mic().disabled).toBe(true)
    await act(async () => slow.resolve(ok([ITEMS.sugar1kg])))
    await findCard('Sugar')
    expect(mic().disabled).toBe(false)
  })

  it('keeps typed orders working', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })

    await app.type('x')

    await findCard('Sugar')
    expect(mic().disabled).toBe(false)
    expect(heard()).toBeNull()
    expect(app.voice.start).not.toHaveBeenCalled()
  })

  it('logs the time from stopping to the result, and no words', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {})
    const app = await start({ 'ek kilo chini': [ITEMS.sugar1kg] })
    app.voice.hears('ek kilo chini')

    await speak(app)
    await findCard('Sugar')

    await waitFor(() =>
      expect(log.mock.calls.map((call) => call.join(' '))).toContainEqual(
        expect.stringMatching(/^voice stop to result \d+ms$/),
      ),
    )
    expect(log.mock.calls.join()).not.toContain('chini')
  })
})

describe('speech that cannot be used', () => {
  it.each<[SpeechError, string]>([
    [
      { code: 'unsupported' },
      'The mic does not work here. Use Chrome over HTTPS or on localhost, or type the order.',
    ],
    [
      { code: 'mic_denied' },
      'Mic permission is off. Allow the mic in the browser settings, or type the order.',
    ],
    [{ code: 'no_mic' }, 'No microphone was found.'],
    [{ code: 'mic_busy' }, 'The mic could not be opened. Another app may be using it.'],
  ])('explains %j when the mic cannot open', async (error, message) => {
    const app = await start({})
    app.voice.start.mockResolvedValueOnce({ ok: false, error })

    await app.user.click(mic())

    expect(await screen.findByText(message)).toBeTruthy()
    expect(mic().disabled).toBe(false)
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })

  it.each<[SpeechError, string]>([
    [{ code: 'too_short' }, 'That was too short. Tap, speak, then tap to stop.'],
    [{ code: 'no_speech' }, NO_SPEECH],
    [{ code: 'recording_failed' }, 'Recording failed. Try again.'],
    [{ code: 'offline' }, 'No internet.'],
    [{ code: 'timeout' }, 'Writing down the speech took too long.'],
    [{ code: 'missing_key' }, 'Speech is not set up on the server.'],
    [{ code: 'bad_config' }, 'Speech is not set up correctly on the server.'],
    [{ code: 'quota' }, 'The speech credit is used up.'],
    [{ code: 'audio_rejected' }, 'The recording could not be understood. Record again.'],
    [{ code: 'bad_request' }, 'The recording could not be sent.'],
    [{ code: 'server_error' }, 'Something went wrong while writing down the speech.'],
    [{ code: 'rate_limited', retryAfterSeconds: null }, 'Too many requests. Wait a little.'],
    [{ code: 'rate_limited', retryAfterSeconds: 9 }, 'Too many requests. Wait 9 seconds.'],
  ])('explains %j after recording', async (error, message) => {
    const app = await start({})
    app.voice.hears(sttError(error))

    await speak(app)

    expect(await screen.findByText(message)).toBeTruthy()
    expect(app.parseOrder).not.toHaveBeenCalled()
  })

  it('sends the same recording again on retry', async () => {
    const retry = vi.fn(async (): Promise<TranscribeResult> => ({ ok: true, transcript: 'x' }))
    const app = await start({ x: [ITEMS.sugar1kg] })
    app.voice.hears({ ok: false, error: { code: 'offline' }, retry })
    await speak(app)
    await screen.findByText('No internet.')

    await app.user.click(button('Retry'))

    await findCard('Sugar')
    expect(retry).toHaveBeenCalledOnce()
    expect(app.voice.start).toHaveBeenCalledOnce()
    expect(heard()).toBe('Heard: x')
    expect(screen.queryByText('No internet.')).toBeNull()
  })

  it('keeps what was typed when speech fails', async () => {
    const app = await start({})
    app.voice.hears(sttError({ code: 'no_speech' }))
    await app.user.type(box(), 'half typed')

    await speak(app)
    await screen.findByText(NO_SPEECH)

    expect(box().value).toBe('half typed')
  })

  it('keeps the transcript when parsing fails, and retries the parse only', async () => {
    const failed: ParseResult = { ok: false, transcript: 'x', error: { code: 'offline' } }
    const app = await start({ x: { each: [failed, ok([ITEMS.sugar1kg])] } })
    app.voice.hears('x')

    await speak(app)
    await screen.findByText('No internet.')
    expect(box().value).toBe('x')
    expect(heard()).toBe('Heard: x')
    await app.user.click(button('Retry'))

    await findCard('Sugar')
    expect(app.voice.start).toHaveBeenCalledOnce()
    expect(app.voice.recordings[0]?.stop).toHaveBeenCalledOnce()
  })

  it.each<[Intent, string]>([
    ['remove_item', 'Changes by voice or text are not supported yet. Use the buttons on the cards.'],
    ['send_whatsapp', 'This command is not supported yet.'],
    ['unknown', 'No item found in that text.'],
  ])('shows the words and makes no card for %s', async (intent, message) => {
    const items = intent === 'remove_item' ? [ITEMS.sugar1kg] : []
    const app = await start({ x: { ok: true, order: order(items, intent) } })
    app.voice.hears('x')

    await speak(app)

    expect(await screen.findByText(message)).toBeTruthy()
    expect(heard()).toBe('Heard: x')
    expect(screen.queryByRole('listitem')).toBeNull()
    expect(app.recordRemoval).not.toHaveBeenCalled()
  })
})

describe('recording and tabs', () => {
  it('keeps the recording with the tab where it started', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    app.voice.hears('x')
    await app.user.click(mic())
    await stopButton()

    await app.user.click(button('New parchi'))
    expect(box().disabled).toBe(false)
    await app.user.click(button(/Stop recording for Parchi 1/))

    await waitFor(() => expect(app.parseOrder).toHaveBeenCalled())
    expect(screen.queryByRole('listitem')).toBeNull()
    expect(heard()).toBeNull()
    await app.user.click(tab(1))
    await findCard('Sugar')
    expect(heard()).toBe('Heard: x')
  })

  it('allows the next recording while the last one is still being read', async () => {
    const slow = deferred<ParseResult>()
    const app = await start({ slow: slow.reply, fast: [ITEMS.parle2] })
    app.voice.hears('slow', 'fast')
    await speak(app)

    await app.user.click(button('New parchi'))
    await speak(app)

    await findCard('Parle-G')
    await act(async () => slow.resolve(ok([ITEMS.sugar1kg])))
    await app.user.click(tab(1))
    await findCard('Sugar')
  })

  it('cancels the recording when its tab is closed', async () => {
    const app = await start({})
    app.voice.hears('x')
    await app.user.click(mic())
    await stopButton()

    await app.user.click(button('Close Parchi 1'))

    await waitFor(() => expect(app.voice.recordings[0]?.cancel).toHaveBeenCalled())
    expect(mic().disabled).toBe(false)
    expect(app.parseOrder).not.toHaveBeenCalled()
  })

  it('drops a transcript that arrives after its tab was closed', async () => {
    const slow = deferred<TranscribeResult>()
    const app = await start({})
    app.voice.hears(slow.reply)
    await speak(app)

    await app.user.click(button('Close Parchi 1'))
    await act(async () => slow.resolve({ ok: true, transcript: 'x' }))

    expect(app.voice.recordings[0]?.cancel).toHaveBeenCalled()
    expect(app.parseOrder).not.toHaveBeenCalled()
    expect(box().value).toBe('')
  })

  it('releases a mic that opens after its tab was closed', async () => {
    const opening = deferred<StartResult>()
    const cancel = vi.fn()
    const app = await start({})
    app.voice.start.mockImplementationOnce(opening.reply)
    await app.user.click(mic())
    expect(button('Starting the mic…').disabled).toBe(true)

    await app.user.click(button('Close Parchi 1'))
    await act(async () =>
      opening.resolve({
        ok: true,
        recording: { stop: async () => ({ ok: true, transcript: 'x' }), cancel },
      }),
    )

    expect(cancel).toHaveBeenCalled()
    expect(mic().disabled).toBe(false)
  })

  it('cancels, and says so, when the page is hidden while listening', async () => {
    const app = await start({})
    app.voice.hears('x')
    await app.user.click(mic())
    await stopButton()

    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(app.voice.recordings[0]?.cancel).toHaveBeenCalled()
    expect(
      screen.getByText('Recording stopped because the app was hidden. Record again.'),
    ).toBeTruthy()
    expect(mic().disabled).toBe(false)
  })

  it('releases the mic when the screen closes', async () => {
    const app = await start({})
    app.voice.hears('x')
    await app.user.click(mic())
    await stopButton()

    cleanup()

    expect(app.voice.recordings[0]?.cancel).toHaveBeenCalled()
  })

  it('leaves the cards alone when a later recording fails', async () => {
    const app = await start({ x: [ITEMS.sugar1kg] })
    app.voice.hears('x', sttError({ code: 'no_speech' }))
    await speak(app)
    await findCard('Sugar')

    await speak(app)

    await screen.findByText(NO_SPEECH)
    expect(card('Sugar')).toBeTruthy()
    expect(total()).toBe('₹45')
  })
})
