'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { addDays, formatShort, SOMEDAY, today } from '@/lib/dates'
import { INBOX_TAG, inboxItems } from '@/lib/life'
import { cleanUrl } from '@/lib/records'
import { useSnapshot } from '@/lib/useSnapshot'
import { MicButton } from './MicButton'
import { DatesTab, HabitsTab, lifeField } from './LifeTabs'
import { OwedTab } from './OwedTab'
import { useToast } from './Toast'

const TABS = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'dates', label: 'Dates & bills' },
  { id: 'habits', label: 'Habits' },
  { id: 'owed', label: 'Debts' },
] as const
type Tab = (typeof TABS)[number]['id']

/** A pasted address becomes a link on a target titled by its site; anything else is just the title. */
function inboxInput(raw: string): { title: string; links?: { url: string }[] } {
  const text = raw.trim()
  const url = /\s/.test(text) ? undefined : cleanUrl(text)
  if (!url) return { title: text }
  const u = new URL(url)
  return { title: `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}`.slice(0, 200), links: [{ url }] }
}

/** Things that do not belong on a day yet: saved links and notes, dates and bills to remember, and habits. */
export default function LifeView() {
  const pathname = usePathname()
  const params = useSearchParams()
  const tab: Tab = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'inbox'
  const go = (t: Tab) => window.history.pushState(null, '', `${pathname}?tab=${t}`)
  // Sharing a page to the installed app arrives as ?url=…&title=…&text=…
  const shared = [params.get('url'), params.get('text'), params.get('title')].find((x) => x && x.trim()) ?? ''

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Life</h1>
      <div role="tablist" aria-label="Life" className="flex gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => go(t.id)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${tab === t.id ? 'bg-accent font-medium text-accent-fg' : 'bg-accent-soft text-accent'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'inbox' && <InboxTab prefill={shared} />}
      {tab === 'dates' && <DatesTab />}
      {tab === 'habits' && <HabitsTab />}
      {tab === 'owed' && <OwedTab />}
    </div>
  )
}

function InboxTab({ prefill }: { prefill: string }) {
  const toast = useToast()
  const snap = useSnapshot()
  const [text, setText] = useState(prefill)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const items = snap ? inboxItems(snap.daily) : null

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    setError(null)
    try {
      // Kept on the "someday" date, so it stays off your day lists until you plan it.
      await api.daily.create(SOMEDAY, { description: '', tags: [INBOX_TAG], ...inboxInput(text) })
      setText('')
      toast('Saved to your inbox')
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const finish = (id: string) => api.daily.update(id, { status: 'completed' }).catch((e: Error) => setError(e.message))
  const plan = (id: string, date: string) =>
    api.daily
      .update(id, { period: date, tags: [] })
      .then(() => toast(`Planned for ${formatShort(date)}`))
      .catch((e: Error) => setError(e.message))
  const remove = (id: string) => {
    if (confirm !== id) return setConfirm(id)
    setConfirm(null)
    api.daily.remove(id).catch((e: Error) => setError(e.message))
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Save a link or a thought now, deal with it later. They stay here, off your daily lists, until you finish them or plan them for a day.</p>
      <form onSubmit={add} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Paste a link or type a note" aria-label="New inbox item" className={`${lifeField} mt-0 flex-1`} />
        <MicButton onText={(t) => setText((x) => (x ? `${x} ${t}` : t))} label="Speak a note" />
        <button disabled={!text.trim()} className="rounded-xl bg-accent px-5 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50">Add</button>
      </form>
      {prefill && text === prefill && <p className="text-sm text-muted">Shared to the app. Tap Add to save it.</p>}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {items === null ? (
        <div className="h-16 animate-pulse rounded-2xl bg-line/60" />
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line py-10 text-center text-sm text-muted">Your inbox is empty.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((t) => (
            <li key={t._id} className="rounded-2xl border border-line bg-surface p-4">
              <p className="wrap-anywhere font-medium">{t.title}</p>
              {t.links?.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="block min-h-11 py-2 text-sm wrap-anywhere text-accent hover:underline">
                  {l.title ?? l.url} ↗<span className="sr-only"> (opens in a new tab)</span>
                </a>
              ))}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <button onClick={() => finish(t._id)} className="min-h-11 rounded-full bg-accent-soft px-4 text-accent">Done</button>
                <label className="flex min-h-11 items-center gap-2 text-muted">
                  Plan for
                  <input type="date" min={today()} defaultValue="" aria-label={`Plan ${t.title} for a day`} onChange={(e) => e.target.value && plan(t._id, e.target.value)} className="rounded-lg border border-line bg-surface px-2 py-2" />
                </label>
                <button onClick={() => plan(t._id, addDays(today(), 1))} className="min-h-11 rounded-full px-3 text-muted hover:bg-line/50">Tomorrow</button>
                <button onClick={() => remove(t._id)} className="ml-auto min-h-11 rounded-full px-3 text-danger hover:bg-line/50">{confirm === t._id ? 'Tap again to remove' : 'Remove'}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
