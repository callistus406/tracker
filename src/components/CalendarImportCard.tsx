'use client'

import { useRef, useState } from 'react'
import { api } from '@/lib/api'
import { today } from '@/lib/dates'
import { parseIcs, type IcsResult } from '@/lib/ics'
import { useToast } from './Toast'

/** Brings meetings and events from a calendar export (.ics) onto the Daily page. */
export function CalendarImportCard() {
  const toast = useToast()
  const file = useRef<HTMLInputElement>(null)
  const [found, setFound] = useState<IcsResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async (f: File | undefined) => {
    if (!f) return
    setError(null)
    setFound(null)
    try {
      const r = parseIcs(await f.text(), today())
      if (!r.events.length) throw new Error('No upcoming events in that file.')
      setFound(r)
    } catch (e) {
      setError((e as Error).message)
    }
    if (file.current) file.current.value = ''
  }

  const run = async () => {
    if (!found) return
    setBusy(true)
    try {
      const { added, skipped } = await api.importEvents(found.events)
      toast(added ? `Added ${added} ${added === 1 ? 'event' : 'events'}${skipped ? `, skipped ${skipped} already there` : ''}` : 'All of those are already on your days')
      setFound(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section id="calendar" className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="font-semibold">Import a calendar</h2>
      <p className="mt-1 text-sm text-muted">
        Export your calendar as an .ics file (Google, Apple and Outlook all can) and load it here. Each upcoming event becomes a target on its day, with its
        start time as the reminder and its length as the planned time. Importing again does not duplicate anything.
      </p>
      <button onClick={() => file.current?.click()} className="mt-4 rounded-xl border border-line px-4 py-2.5 text-sm hover:bg-line/50">Choose a .ics file</button>
      <input ref={file} type="file" accept=".ics,text/calendar" hidden onChange={(e) => load(e.target.files?.[0])} />
      {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
      {found && (
        <div className="mt-4 rounded-xl bg-accent-soft p-3 text-sm">
          <p className="font-medium">{found.events.length} upcoming {found.events.length === 1 ? 'event' : 'events'}, {found.events[0].date} to {found.events[found.events.length - 1].date}</p>
          <ul className="mt-1 list-inside list-disc text-muted">
            {found.events.slice(0, 4).map((e, i) => <li key={i}>{e.date}{e.time ? ` ${e.time}` : ''} {e.title}</li>)}
            {found.events.length > 4 && <li>and {found.events.length - 4} more</li>}
          </ul>
          {found.notes.map((n) => <p key={n} className="mt-1 text-muted">{n}</p>)}
          <div className="mt-3 flex gap-2">
            <button onClick={() => setFound(null)} className="rounded-xl border border-line px-4 py-2.5">Cancel</button>
            <button onClick={run} disabled={busy} className="rounded-xl bg-accent px-4 py-2.5 font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50">{busy ? 'Importing…' : `Import ${found.events.length}`}</button>
          </div>
        </div>
      )}
    </section>
  )
}
