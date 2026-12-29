'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { MAX_JOURNAL } from '@/lib/records'
import { buildSchedule } from '@/lib/schedule'
import { today } from '@/lib/dates'
import { useSnapshot } from '@/lib/useSnapshot'
import { useToast } from './Toast'
import type { DailyTarget } from '@/types'

/** The day's time blocks, in order, with overlaps flagged. Shown only when something has a start time. */
export function ScheduleCard({ items }: { items: DailyTarget[] }) {
  const blocks = buildSchedule(items)
  if (!blocks.length) return null
  return (
    <section aria-label="Schedule" className="rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">Schedule</h2>
      <ol className="mt-2 space-y-1.5">
        {blocks.map((b) => (
          <li key={b.id} className="flex items-baseline gap-3 text-sm">
            <span className="w-24 shrink-0 tabular-nums text-muted">{b.end ? `${b.start}–${b.end}` : b.start}</span>
            <span className={`min-w-0 flex-1 wrap-anywhere ${b.done ? 'text-muted line-through' : ''}`}>{b.title}</span>
            {b.overlap && <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-xs text-warn">overlaps</span>}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** A longer note for the day. Saved when you leave the box. Hidden for days that have not happened yet. */
export function JournalCard({ date }: { date: string }) {
  const toast = useToast()
  const snap = useSnapshot()
  const saved = snap?.marks.find((m) => m.type === 'journal' && m.key === date)?.text ?? ''
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  // Show what is stored whenever the day (or a synced change) brings a different value.
  useEffect(() => {
    setText(saved)
    setOpen(!!saved)
  }, [saved, date])
  if (date > today()) return null

  const save = async () => {
    if (text.trim() === saved) return
    try {
      await api.marks.setJournal(date, text)
      toast(text.trim() ? 'Journal saved' : 'Journal entry removed')
    } catch (e) {
      toast((e as Error).message)
    }
  }

  return (
    <section aria-label="Journal" className="rounded-2xl border border-line bg-surface p-4">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between text-left text-sm font-semibold">
        Journal
        <span className="text-xs font-normal text-muted">{open ? 'Hide' : saved ? 'Show' : 'Write something'}</span>
      </button>
      {open && (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={save}
          maxLength={MAX_JOURNAL}
          rows={5}
          placeholder="What happened today? What did you learn?"
          aria-label="Journal entry"
          className="mt-3 w-full rounded-xl border border-line bg-bg p-3 text-sm"
        />
      )}
    </section>
  )
}
