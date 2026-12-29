import { afterEach, describe, expect, it, vi } from 'vitest'
import { dictate, listen, LANGS } from './voice'

type Handler = (e: unknown) => void
class Fake {
  static last: Fake
  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 1
  onresult: Handler | null = null
  onerror: Handler | null = null
  onend: (() => void) | null = null
  constructor() {
    Fake.last = this
  }
  start() {}
  stop() {
    this.onend?.()
  }
}
const result = (text: string, isFinal: boolean) => Object.assign([{ transcript: text }], { isFinal })

// No DOM in this test setup: a bare window and navigator are all voice.ts reads.
const stub = () => {
  vi.stubGlobal('window', { SpeechRecognition: Fake })
  vi.stubGlobal('navigator', { language: 'en-US' })
}
afterEach(() => vi.unstubAllGlobals())

describe('listen', () => {
  it('keeps listening through pauses and delivers each finished phrase once', () => {
    stub()
    const texts: string[] = []
    const interim: string[] = []
    listen((t) => texts.push(t), () => {}, () => {}, (t) => interim.push(t))
    const r = Fake.last
    expect(r.continuous).toBe(true)
    expect(r.interimResults).toBe(true)
    r.onresult?.({ resultIndex: 0, results: [result('read the', false)] })
    r.onresult?.({ resultIndex: 0, results: [result('read the paper', true)] })
    // A browser that resends the finished phrase must not duplicate it.
    r.onresult?.({ resultIndex: 0, results: [result('read the paper', true)] })
    r.onresult?.({ resultIndex: 1, results: [result('read the paper', true), result('for an hour', true)] })
    expect(texts).toEqual(['read the paper', 'for an hour'])
    expect(interim[0]).toBe('read the')
  })

  it('does not report a user stop as an error', () => {
    stub()
    const errors: string[] = []
    listen(() => {}, (m) => errors.push(m), () => {})
    Fake.last.onerror?.({ error: 'aborted' })
    Fake.last.onerror?.({ error: 'not-allowed' })
    expect(errors).toEqual(['Microphone access is blocked. Allow it in your browser settings.'])
  })
})

describe('dictate', () => {
  it('turns spoken punctuation into symbols', () => {
    expect(dictate('call mum comma then the gym question mark')).toBe('call mum, then the gym?')
    expect(dictate('first line new line second line')).toBe('first line\nsecond line')
    expect(dictate('finish report full stop')).toBe('finish report.')
  })
  it('turns "hashtag word" into a tag and leaves ordinary words alone', () => {
    expect(dictate('read paper hashtag Research')).toBe('read paper #research')
    expect(dictate('read paper hash tag research')).toBe('read paper #research')
    expect(dictate('grace period and a hashed password')).toBe('grace period and a hashed password')
  })
  it('makes "new line" a space in a single-line field', () => {
    expect(dictate('one new line two', false)).toBe('one two')
  })
})

describe('listen keeps going', () => {
  it('restarts after the browser ends a session, until stopped', () => {
    vi.useFakeTimers()
    stub()
    const texts: string[] = []
    let finished = false
    const stop = listen((t) => texts.push(t), () => {}, () => (finished = true))
    const first = Fake.last
    vi.advanceTimersByTime(1500)
    first.onend?.() // browser ended after a pause; should restart, not finish
    expect(finished).toBe(false)
    first.onresult?.({ resultIndex: 0, results: [result('buy milk', true)] })
    expect(texts).toEqual(['buy milk'])
    stop()
    expect(finished).toBe(true)
    vi.useRealTimers()
  })
  it('reports silence from the start, once, and stops', () => {
    stub()
    const errors: string[] = []
    let finished = false
    listen(() => {}, (m) => errors.push(m), () => (finished = true))
    Fake.last.onerror?.({ error: 'no-speech' })
    Fake.last.onend?.()
    expect(errors).toEqual(['Did not hear anything. Try again.'])
    expect(finished).toBe(true)
  })
  it('offers a browser default and unique languages', () => {
    expect(LANGS[0].id).toBe('')
    expect(new Set(LANGS.map((l) => l.id)).size).toBe(LANGS.length)
  })
})
