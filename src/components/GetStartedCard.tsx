'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { lastBackup } from '@/lib/api'
import { finishWelcome, welcomeDone } from '@/lib/dashboard'
import { loadRole } from '@/lib/learnStore'
import { anyEnabled, loadSettings } from '@/lib/reminders'
import { INBOX_TAG } from '@/lib/life'
import { syncStatus } from '@/lib/sync'
import { useSnapshot } from '@/lib/useSnapshot'

/** A person with this many targets already knows their way around. */
const SETTLED = 20

interface Step {
  id: string
  label: string
  hint: string
  href: string
  done: boolean
}

/** A short checklist for a new user. It ticks itself as things get done, and goes away when finished or closed. */
export function GetStartedCard() {
  const snap = useSnapshot()
  const [closed, setClosed] = useState(true)
  const [device, setDevice] = useState({ reminders: false, safe: false, role: false })
  useEffect(() => {
    setClosed(welcomeDone())
    setDevice({
      reminders: anyEnabled(loadSettings()),
      safe: syncStatus().connected || lastBackup() !== null,
      role: loadRole() !== null,
    })
  }, [snap])

  if (closed || !snap) return null
  const targets = snap.daily.filter((t) => !t.tags?.includes(INBOX_TAG))
  if (targets.length > SETTLED) return null

  const steps: Step[] = [
    { id: 'add', label: 'Add your first target', hint: 'Quick add understands “gym tomorrow 6pm #health”.', href: '/daily', done: targets.length > 0 },
    { id: 'finish', label: 'Finish one', hint: 'Finishing targets earns XP and builds streaks.', href: '/daily', done: targets.some((t) => t.status === 'completed') },
    { id: 'week', label: 'Plan your week', hint: 'Add a weekly target, or import a plan as JSON.', href: '/weekly', done: snap.weekly.length > 0 },
    { id: 'remind', label: 'Turn on reminders', hint: 'A morning nudge is enough to start.', href: '/settings/#reminders', done: device.reminders },
    { id: 'safe', label: 'Keep your data safe', hint: 'Connect sync, or make a backup.', href: '/settings/#sync', done: device.safe },
    { id: 'learn', label: 'Pick your role for Learn', hint: 'Daily phrases and vocabulary for your job.', href: '/learn', done: device.role },
  ]
  const left = steps.filter((s) => !s.done)
  if (!left.length) return null
  const next = left[0]

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-labelledby="get-started">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="get-started" className="font-semibold">Get started 👋</h2>
          <p className="text-xs text-muted">{steps.length - left.length} of {steps.length} done</p>
        </div>
        <button
          onClick={() => {
            finishWelcome()
            setClosed(true)
          }}
          className="-m-2 rounded-xl p-2 text-sm text-muted hover:bg-line/50"
          aria-label="Hide the getting started list"
        >
          Hide
        </button>
      </div>
      <ul className="mt-3 divide-y divide-line">
        {steps.map((s) => (
          <li key={s.id}>
            <Link href={s.href} className="flex min-h-12 items-center gap-3 py-2">
              <span
                aria-hidden
                className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs ${s.done ? 'border-accent bg-accent text-accent-fg' : 'border-line text-transparent'}`}
              >
                ✓
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-medium ${s.done ? 'text-muted line-through' : ''}`}>{s.label}{s.done && <span className="sr-only"> (done)</span>}</span>
                {!s.done && <span className="block text-xs text-muted">{s.hint}</span>}
              </span>
              {!s.done && <span className="text-muted" aria-hidden>→</span>}
            </Link>
          </li>
        ))}
      </ul>
      <Link href={next.href} className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90">
        {next.label}
      </Link>
    </section>
  )
}
