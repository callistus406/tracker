'use client'

import { useEffect, useState } from 'react'
import { loadServer, recorderSupported, saveServer, serverTranscriptionReady } from '@/lib/recorder'
import { LANGS, loadAuto, loadLang, saveAuto, saveLang, voiceSupported } from '@/lib/voice'
import { MicButton } from './MicButton'

const card = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'

/** Language for speaking, and a place to try the microphone before relying on it. */
export function VoiceCard() {
  const [lang, setLang] = useState('')
  const [supported, setSupported] = useState(true)
  const [test, setTest] = useState('')
  const [auto, setAuto] = useState(false)
  const [server, setServer] = useState(false)
  const [serverMsg, setServerMsg] = useState('')
  useEffect(() => {
    setLang(loadLang())
    setAuto(loadAuto())
    setServer(loadServer())
    setSupported(voiceSupported())
  }, [])

  const toggleServer = async (on: boolean) => {
    setServerMsg('')
    if (on) {
      if (!recorderSupported()) return setServerMsg('This browser cannot record audio.')
      setServerMsg('Checking the server…')
      if (!(await serverTranscriptionReady())) return setServerMsg('Not available: connect sync below, and ask whoever runs the server to set OPENAI_API_KEY.')
      setServerMsg('')
    }
    saveServer(on)
    setServer(on)
    setSupported(voiceSupported())
  }

  return (
    <section id="voice" className={card} aria-labelledby="voice-h">
      <h2 id="voice-h" className="font-semibold">Voice input</h2>
      {!supported && !server ? (
        <p className="mt-2 text-sm text-muted">
          This browser has no speech recognition, so the microphone button is hidden. Chrome, Edge and Safari have it.
        </p>
      ) : (
        <>
          <label className="mt-3 block text-sm">
            <span className="font-medium">Language you speak</span>
            <select
              value={lang}
              onChange={(e) => {
                setLang(e.target.value)
                saveLang(e.target.value)
              }}
              className="mt-1 block w-full rounded-xl border border-line bg-surface px-3 py-3 text-base sm:max-w-xs"
            >
              {LANGS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-xs text-muted">
            Wrong words usually mean the wrong language here. Say “comma”, “question mark” or “new line” for
            punctuation, and “hashtag health” for #health.
          </p>
          <label className="mt-3 flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => {
                setAuto(e.target.checked)
                saveAuto(e.target.checked)
              }}
              className="mt-0.5 size-5 accent-[var(--accent)]"
            />
            <span>
              Run voice commands without checking
              <span className="block text-xs text-muted">Off by default: you see and can fix the words first. Undo is always offered.</span>
            </span>
          </label>
          <label className="mt-3 flex items-start gap-3 text-sm">
            <input type="checkbox" checked={server} onChange={(e) => void toggleServer(e.target.checked)} className="mt-0.5 size-5 accent-[var(--accent)]" />
            <span>
              Use more accurate transcription
              <span className="block text-xs text-muted">
                Records up to a minute, then sends that audio to your server and on to OpenAI to be turned into text. Nothing is kept by this app. Off by default.
              </span>
              {serverMsg && <span className="block text-xs text-danger" role="status">{serverMsg}</span>}
            </span>
          </label>
          <div className="mt-3 flex gap-2">
            <textarea
              value={test}
              onChange={(e) => setTest(e.target.value)}
              rows={2}
              placeholder="Try it: tap the microphone and speak"
              aria-label="Try voice input"
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none placeholder:text-muted focus:border-accent"
            />
            <MicButton onText={(t) => setTest((x) => (x ? `${x} ${t}` : t))} label="Try the microphone" />
          </div>
          <p className="mt-2 text-xs text-muted">
            {server
              ? 'Tap the microphone to start recording and tap again to transcribe. The audio goes to your server and OpenAI. This app stores none.'
              : 'Your browser does the transcribing and may send the audio to its own speech service. This app stores no audio.'}
          </p>
        </>
      )}
    </section>
  )
}
