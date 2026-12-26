'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { celebrate } from '@/lib/feel'
import { activeSession, clearSession, endsAt, FOCUS_EVENT, type Session } from '@/lib/focus'
import { syncTimer } from '@/lib/push'
import { notify } from '@/lib/reminders'
import { timerMessage } from '@/lib/timerPush'
import { useToast } from './Toast'

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The running focus session: a small timer in the corner, and it logs the time when it ends. */
export function FocusRunner() {
  const toast = useToast()
  const [session, setSession] = useState<Session | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const finish = useCallback(
    async (s: Session, minutes: number, completed: boolean) => {
      clearSession()
      if (minutes < 1) return toast('Too short to log.')
      try {
        await (s.kind === 'daily' ? api.daily : api.weekly).update(s.id, { addFocus: minutes })
        toast(`Logged ${minutes} min on “${s.title}”`)
      } catch {
        toast('That target is gone, so the time was not logged.')
      }
      if (completed) {
        celebrate('focus')
        const msg = timerMessage({ title: s.title, minutes, planned: !!s.planned })
        void notify(msg.title, msg.body, '/', 'focus')
        if (s.planned) {
          toast(`Time’s up: “${s.title}”`, {
            ms: 20_000,
            action: {
              label: 'Mark done',
              onClick: () => void (s.kind === 'daily' ? api.daily : api.weekly).update(s.id, { status: 'completed' }).catch(() => toast('Could not mark it done.')),
            },
          })
        }
      }
    },
    [toast],
  )

  useEffect(() => {
    const read = () => setSession(activeSession())
    read()
    window.addEventListener(FOCUS_EVENT, read)
    return () => window.removeEventListener(FOCUS_EVENT, read)
  }, [])

  // Tell the server about the timer, so the end is announced even if the app is closed by then.
  useEffect(() => {
    void syncTimer(session)
  }, [session])

  // Tick while a session runs; if the app was closed past the end, finish it as soon as it reopens.
  useEffect(() => {
    if (!session) return
    const tick = () => {
      const t = Date.now()
      setNow(t)
      if (t >= endsAt(session)) void finish(session, session.minutes, true)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [session, finish])

  if (!session) return null
  const left = endsAt(session) - now
  const elapsedMin = Math.floor((now - session.start) / 60_000)
  return (
    <div
      className="pointer-events-auto flex max-w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-lg"
      role="timer"
      aria-label={`Focus on ${session.title}, ${mmss(left)} left`}
    >
      <span className="text-lg" aria-hidden>🎯</span>
      <div className="min-w-0">
        <p className="text-xl font-semibold tabular-nums leading-tight">{mmss(left)}</p>
        <p className="max-w-40 truncate text-xs text-muted">{session.title}</p>
      </div>
      <button onClick={() => finish(session, elapsedMin, false)} className="rounded-xl border border-line px-3 py-2 text-sm hover:bg-line/50">
        {elapsedMin >= 1 ? `Stop · log ${elapsedMin}m` : 'Cancel'}
      </button>
    </div>
  )
}
