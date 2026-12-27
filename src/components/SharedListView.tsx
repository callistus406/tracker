'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_ITEM_TITLE, MAX_LIST_ITEMS, MAX_NAME, ordered, type ListItem, type ListOp } from '@/lib/lists'

interface View {
  title: string
  items: ListItem[]
  updatedAt: string
  expiresAt: string | null
}

const NAME_KEY = 'tt-list-name'
const POLL_MS = 10_000
const field = 'min-w-0 rounded-xl border border-line bg-surface px-3 py-3 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/30'

/** A list that several people tick off at once. It re-reads the server every few seconds while the page is open. */
export function SharedListView({ token, initial }: { token: string; initial: View }) {
  const [view, setView] = useState<View | null>(initial)
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [stopped, setStopped] = useState(false)
  const busy = useRef(0)
  const url = `/api/lists/${token}/`

  useEffect(() => setName(localStorage.getItem(NAME_KEY) ?? ''), [])

  const settle = useCallback(async (res: Response) => {
    if (res.status === 404) return setStopped(true)
    const body = await res.json().catch(() => null)
    if (!res.ok) return setError(body?.error ?? 'Something went wrong. Try again.')
    setError(null)
    setView(body)
  }, [])

  const refresh = useCallback(async () => {
    if (busy.current || document.hidden) return // never overwrite a change that is still on its way
    try {
      await settle(await fetch(url, { cache: 'no-store' }))
    } catch {
      setError('Can’t reach the server. Showing the last version you saw.')
    }
  }, [settle, url])

  useEffect(() => {
    const id = setInterval(refresh, POLL_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refresh])

  const send = async (op: ListOp, optimistic?: (v: View) => View) => {
    const before = view
    if (optimistic && before) setView(optimistic(before))
    busy.current++
    try {
      await settle(await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(op) }))
    } catch {
      if (before) setView(before)
      setError('Can’t reach the server. Your change was not saved.')
    } finally {
      busy.current--
    }
  }
  const who = name.trim() || undefined

  if (stopped) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">This list is no longer shared</h1>
        <p className="mt-2 text-sm text-muted">It may have expired, or the person who shared it has stopped sharing. Ask them for a new link.</p>
      </main>
    )
  }
  if (!view) return null
  const items = ordered(view.items)
  const left = view.items.filter((i) => !i.done).length

  return (
    <main className="mx-auto max-w-xl px-4 py-8 sm:py-12">
      <h1 className="text-2xl font-semibold wrap-anywhere">{view.title}</h1>
      <p className="mt-1 text-sm text-muted" role="status">
        {view.items.length === 0 ? 'Nothing here yet.' : left === 0 ? 'All done.' : `${left} of ${view.items.length} to go`}
      </p>

      <form
        className="mt-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const title = text.trim()
          if (!title) return
          setText('')
          void send({ op: 'add', title, name: who })
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_ITEM_TITLE} placeholder="Add something" aria-label="Add something" className={`${field} flex-1`} />
        <button disabled={!text.trim() || view.items.length >= MAX_LIST_ITEMS} className="min-h-12 rounded-xl bg-accent px-5 font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50">
          Add
        </button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}

      <ul className="mt-4 divide-y divide-line">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 py-1">
            <button
              role="checkbox"
              aria-checked={i.done}
              aria-label={i.title}
              onClick={() => send({ op: 'toggle', id: i.id, done: !i.done, name: who }, (v) => ({ ...v, items: v.items.map((x) => (x.id === i.id ? { ...x, done: !x.done } : x)) }))}
              className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left"
            >
              <span aria-hidden className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 ${i.done ? 'border-accent bg-accent text-accent-fg' : 'border-line'}`}>
                {i.done && '✓'}
              </span>
              <span className="min-w-0">
                <span className={`block wrap-anywhere ${i.done ? 'text-muted line-through' : ''}`}>{i.title}</span>
                {i.by && <span className="block text-xs text-muted wrap-anywhere">{i.done ? 'Done' : 'Added'} by {i.by}</span>}
              </span>
            </button>
            <button
              onClick={() => send({ op: 'remove', id: i.id }, (v) => ({ ...v, items: v.items.filter((x) => x.id !== i.id) }))}
              aria-label={`Remove ${i.title}`}
              className="min-h-12 min-w-12 rounded-lg text-muted hover:bg-line/50"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>

      <label className="mt-8 block text-sm font-medium">
        Your name <span className="font-normal text-muted">(optional, shown next to what you change)</span>
        <input
          value={name}
          maxLength={MAX_NAME}
          onChange={(e) => {
            setName(e.target.value)
            try {
              localStorage.setItem(NAME_KEY, e.target.value)
            } catch {}
          }}
          className={`${field} mt-1 w-full`}
        />
      </label>
      <p className="mt-6 border-t border-line pt-4 text-xs text-muted">
        Anyone with this link can see and change this list
        {view.expiresAt ? `, until ${new Date(view.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}. Names are typed in by each person and are not checked.
      </p>
    </main>
  )
}
