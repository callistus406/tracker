// Speech to text through the browser's own recognition (Chrome, Edge and Safari have it). Nothing is
// sent by this app; the browser may use its speech service to transcribe, which is why it is opt-in per tap.
import { listenServer, loadServer, recorderSupported } from './recorder'

interface Recognition {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  continuous: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}
type Ctor = new () => Recognition

const ctor = (): Ctor | undefined => {
  if (typeof window === 'undefined') return undefined
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const voiceSupported = () => !!ctor() || (loadServer() && recorderSupported())

export const LANG_KEY = 'tt-voice-lang'
export const LANGS: { id: string; label: string }[] = [
  { id: '', label: 'Same as my browser' },
  { id: 'en-US', label: 'English (US)' },
  { id: 'en-GB', label: 'English (UK)' },
  { id: 'en-NG', label: 'English (Nigeria)' },
  { id: 'en-IN', label: 'English (India)' },
  { id: 'en-ZA', label: 'English (South Africa)' },
  { id: 'en-AU', label: 'English (Australia)' },
  { id: 'fr-FR', label: 'Français' },
  { id: 'es-ES', label: 'Español' },
  { id: 'de-DE', label: 'Deutsch' },
  { id: 'pt-BR', label: 'Português (Brasil)' },
  { id: 'it-IT', label: 'Italiano' },
  { id: 'hi-IN', label: 'हिन्दी' },
]
export const AUTO_KEY = 'tt-voice-auto'
/** True when the user chose to run voice commands without checking the words first. */
export const loadAuto = (): boolean => {
  try {
    return localStorage.getItem(AUTO_KEY) === '1'
  } catch {
    return false
  }
}
export const saveAuto = (on: boolean) => {
  try {
    if (on) localStorage.setItem(AUTO_KEY, '1')
    else localStorage.removeItem(AUTO_KEY)
  } catch {}
}
export const loadLang = (): string => {
  try {
    const v = localStorage.getItem(LANG_KEY) ?? ''
    return LANGS.some((l) => l.id === v) ? v : ''
  } catch {
    return ''
  }
}
export const saveLang = (id: string) => {
  try {
    if (id) localStorage.setItem(LANG_KEY, id)
    else localStorage.removeItem(LANG_KEY)
  } catch {}
}

const SPOKEN: [RegExp, string][] = [
  [/\s*\b(?:new line|new paragraph)\b\s*/gi, '\n'],
  [/\s*\b(?:question mark)\b/gi, '?'],
  [/\s*\b(?:exclamation (?:mark|point))\b/gi, '!'],
  [/\s*\b(?:full stop)\b/gi, '.'],
  [/\s*\bcomma\b/gi, ','],
]
/**
 * Turns spoken punctuation into symbols ("call mum comma then gym" → "call mum, then gym", "hashtag health"
 * → "#health"). Only unambiguous words are treated as commands, so ordinary speech is left alone.
 * A single-line field passes multiline: false, which turns "new line" into a space.
 */
export function dictate(text: string, multiline = true): string {
  let out = text.replace(/\b(?:hash ?tag|hash)\s+([a-z0-9_]+)/gi, (_, w: string) => `#${w.toLowerCase()}`)
  for (const [re, sym] of SPOKEN) out = out.replace(re, sym === '\n' && !multiline ? ' ' : sym)
  return out.replace(/[ \t]{2,}/g, ' ').trim()
}

const MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in your browser settings.',
  'service-not-allowed': 'Microphone access is blocked. Allow it in your browser settings.',
  'no-speech': 'Did not hear anything. Try again.',
  'audio-capture': 'No microphone found.',
  network: 'Speech recognition needs a connection.',
}
// Not failures: the user (or the browser) ended the session.
const QUIET = new Set(['aborted'])
const MAX_MS = 120_000
const MAX_RESTARTS = 20

/**
 * Listens until stopped or the browser hears a long pause. `onText` gets each finished phrase once, so a
 * long sentence with pauses is not cut at the first breath; `onInterim` gets the live guess for display.
 * `done` runs when listening ends; `onError` gets a message fit to show. Returns a stop function.
 */
export function listen(
  onText: (text: string) => void,
  onError: (message: string) => void,
  done: () => void,
  onInterim?: (text: string) => void,
): () => void {
  if (loadServer() && recorderSupported()) return listenServer(onText, onError, done, onInterim, loadLang())
  const C = ctor()
  if (!C) {
    onError('Voice input is not available in this browser.')
    done()
    return () => {}
  }
  const rec = new C()
  rec.lang = loadLang() || navigator.language || 'en-US'
  rec.continuous = true
  rec.interimResults = true
  rec.maxAlternatives = 1
  // Some Android browsers resend a finished phrase; remember what was already delivered.
  let delivered = 0
  let heard = false
  rec.onresult = (e) => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const text = e.results[i][0]?.transcript?.trim()
      if (!text) continue
      if (!e.results[i].isFinal) {
        interim += `${interim ? ' ' : ''}${text}`
      } else if (i >= delivered) {
        delivered = i + 1
        heard = true
        onText(text)
      }
    }
    onInterim?.(interim)
  }
  rec.onerror = (e) => {
    // Quiet after you have spoken is normal (the session restarts); quiet from the start is worth saying.
    if (e.error === 'no-speech' && heard) return
    if (!QUIET.has(e.error)) onError(MESSAGES[e.error] ?? 'Voice input failed. Try again.')
    if (e.error !== 'aborted') wanted = false
  }
  // Browsers end a session after a few seconds of quiet, and some mobile ones after every phrase. Keep
  // going until the user stops, unless sessions end at once (a real failure) or it has run too long.
  let wanted = true
  let restarts = 0
  let startedAt = 0
  const begin = () => {
    delivered = 0
    startedAt = Date.now()
    rec.start()
  }
  const giveUp = () => {
    wanted = false
    onInterim?.('')
    done()
  }
  const hardStop = setTimeout(() => {
    wanted = false
    rec.stop()
  }, MAX_MS)
  rec.onend = () => {
    if (wanted && restarts < MAX_RESTARTS && Date.now() - startedAt > 600) {
      restarts++
      try {
        begin()
        return
      } catch {}
    }
    clearTimeout(hardStop)
    giveUp()
  }
  try {
    begin()
  } catch {
    clearTimeout(hardStop)
    onError('Voice input could not start. Try again.')
    giveUp()
  }
  return () => {
    wanted = false
    clearTimeout(hardStop)
    rec.stop()
  }
}
