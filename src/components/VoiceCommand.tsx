'use client'

import { useEffect, useRef, useState } from 'react'
import { today } from '@/lib/dates'
import { SYNCED_EVENT } from '@/lib/sync'
import { loadAuto, listen, voiceSupported } from '@/lib/voice'
import { describeCommand, parseCommand } from '@/lib/voiceCommands'
import { runCommand } from '@/lib/voiceActions'
import { loadSpend, money } from '@/lib/spend'
import { useToast } from './Toast'

/**
 * Floating microphone: say what you want ("add task call mum tomorrow at 5") and it is done, with Undo.
 * By default the words are shown first, editable, with what they will do, because speech recognition
 * mishears; "Run without checking" in Settings skips that step.
 */
export function VoiceCommand() {
  const toast = useToast()
  const [supported, setSupported] = useState(false)
  const [on, setOn] = useState(false)
  const [heard, setHeard] = useState('')
  const [review, setReview] = useState<string | null>(null)
  const stop = useRef<() => void>(() => {})
  const handled = useRef(false)
  useEffect(() => {
    setSupported(voiceSupported())
    return () => stop.current()
  }, [])
  useEffect(() => {
    if (review === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReview(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [review])
  if (!supported) return null

  // Lists on the open page reload on this event; a voice command changes data behind their back.
  const refresh = () => window.dispatchEvent(new Event(SYNCED_EVENT))

  const run = async (spoken: string) => {
    try {
      const out = await runCommand(parseCommand(spoken, today()), today())
      refresh()
      toast(
        out.message,
        out.undo && { action: { label: 'Undo', onClick: () => void out.undo?.().then(() => { refresh(); toast('Undone') }) }, ms: 8000 },
      )
    } catch (e) {
      toast((e as Error).message)
    }
  }

  const start = () => {
    handled.current = false
    setReview(null)
    setOn(true)
    stop.current = listen(
      (text) => {
        // One command per tap: act on the first finished phrase, then stop listening.
        if (handled.current) return
        handled.current = true
        stop.current()
        if (loadAuto()) void run(text)
        else setReview(text)
      },
      (m) => toast(m),
      () => setOn(false),
      setHeard,
    )
  }
  const toggle = () => (on ? stop.current() : start())

  const spend = loadSpend()
  const parsed = review === null ? null : parseCommand(review, today())
  const meaning = parsed ? describeCommand(parsed, today(), (n) => money(n, spend.currency)) : ''

  return (
    <>
      {review !== null && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl md:inset-x-auto md:right-6 md:bottom-6 md:w-[26rem] md:rounded-2xl md:border">
          <label className="block text-sm font-medium" htmlFor="voice-words">
            Did I hear that right?
          </label>
          <textarea
            id="voice-words"
            value={review}
            onChange={(e) => setReview(e.target.value)}
            rows={2}
            maxLength={400}
            autoFocus
            className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-accent"
          />
          <p role="status" className="mt-2 text-sm text-muted">{meaning}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => {
                const words = review
                setReview(null)
                void run(words)
              }}
              disabled={parsed?.kind === 'empty'}
              className="min-h-11 flex-1 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50"
            >
              Do it
            </button>
            <button onClick={start} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:bg-line/50">Speak again</button>
            <button onClick={() => setReview(null)} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:bg-line/50">Cancel</button>
          </div>
        </div>
      )}
      <div className="pointer-events-none fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex flex-col items-end gap-2 md:bottom-6">
        {on && (
          <span role="status" className="max-w-[min(20rem,80vw)] rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-lg">
            <span className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-accent align-middle" aria-hidden />
            {heard || <span className="text-muted">Say a command… “add task …”, “spent 20 on lunch”</span>}
          </span>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-pressed={on}
          aria-label={on ? 'Stop listening' : 'Voice command'}
          title="Voice command: add a task, note, expense or mark one done"
          className={`pointer-events-auto flex size-12 items-center justify-center rounded-full border shadow-lg ${on ? 'border-accent bg-accent-soft text-accent' : 'border-accent bg-accent text-accent-fg'} ${review !== null ? 'invisible' : ''}`}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
          </svg>
        </button>
      </div>
    </>
  )
}
