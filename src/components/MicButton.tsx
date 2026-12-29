'use client'

import { useEffect, useRef, useState } from 'react'
import { dictate, listen, voiceSupported } from '@/lib/voice'
import { useToast } from './Toast'

/** Speak instead of type. Hidden where the browser has no speech recognition. */
export function MicButton({
  onText,
  label = 'Speak',
  multiline = true,
}: {
  onText: (text: string) => void
  label?: string
  /** False for single-line fields, where "new line" is not a thing. */
  multiline?: boolean
}) {
  const toast = useToast()
  const [supported, setSupported] = useState(false)
  const [on, setOn] = useState(false)
  const [heard, setHeard] = useState('')
  const stop = useRef<() => void>(() => {})
  useEffect(() => {
    setSupported(voiceSupported())
    return () => stop.current()
  }, [])
  if (!supported) return null

  const toggle = () => {
    if (on) return stop.current()
    setOn(true)
    stop.current = listen((t) => onText(dictate(t, multiline)), (m) => toast(m), () => setOn(false), setHeard)
  }
  return (
    <>
    <span className="relative flex shrink-0">
    {on && (
      <span
        role="status"
        className="pointer-events-none absolute bottom-full right-0 z-30 mb-2 w-max max-w-[min(20rem,80vw)] rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-lg"
      >
        <span className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-accent align-middle" aria-hidden />
        {heard || <span className="text-muted">Listening… tap again when done</span>}
      </span>
    )}
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      aria-label={on ? 'Stop listening' : label}
      title="Uses your browser’s speech recognition"
      className={`flex size-12 shrink-0 items-center justify-center rounded-xl border ${on ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-muted hover:bg-line/50'}`}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    </button>
    </span>
    </>
  )
}
