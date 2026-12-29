'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { formatShort } from '@/lib/dates'
import { MAX_ITEM_TITLE, MAX_LIST_ITEMS, MAX_LIST_TITLE } from '@/lib/lists'
import { createList, listLists, savedListLinks, stopList, type ListInfo } from '@/lib/listsClient'
import { EXPIRY_CHOICES } from '@/lib/share'
import { syncStatus } from '@/lib/sync'
import { useToast } from './Toast'

const field = 'mt-1 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-3 text-base font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/30'
const card = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'
const expiryLabel = (d: number | null) => (d === null ? 'Until I stop sharing' : d === 1 ? '1 day' : `${d} days`)

/** Lists that other people can tick off and add to through a link. Nothing else in the app is reachable from it. */
export default function ListsView() {
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [lines, setLines] = useState('')
  const [expiry, setExpiry] = useState<number | null>(30)
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<string | null>(null)
  const [active, setActive] = useState<ListInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stopping, setStopping] = useState<string | null>(null)
  const [connected, setConnected] = useState(true)

  const items = lines.split('\n').map((l) => l.trim()).filter(Boolean)
  const tooMany = items.length > MAX_LIST_ITEMS
  const tooLong = items.some((i) => i.length > MAX_ITEM_TITLE)

  const refresh = useCallback(() => {
    listLists().then(setActive).catch((e: Error) => setError(e.message))
  }, [])
  useEffect(() => {
    const ok = syncStatus().connected
    setConnected(ok)
    if (ok) refresh()
  }, [refresh])

  if (!connected) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Shared lists</h1>
        <p className={`${card} text-sm`}>
          Lists are stored on your server, so sharing needs sync to be connected first.{' '}
          <Link href="/settings/#sync" className="text-accent underline">Connect sync in Settings</Link>.
        </p>
      </div>
    )
  }

  const create = async () => {
    if (!title.trim() || tooMany || tooLong) return
    setBusy(true)
    setError(null)
    try {
      const r = await createList(title.trim(), items, expiry)
      setMade(r.url)
      setTitle('')
      setLines('')
      refresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      toast('Link copied')
    } catch {
      toast('Could not copy. Select the link and copy it by hand.')
    }
  }
  const send = (url: string, name: string) => {
    if (navigator.share) void navigator.share({ title: name, url }).catch(() => {})
    else void copy(url)
  }
  const stop = async (id: string) => {
    try {
      await stopList(id)
      setStopping(null)
      setActive((a) => a?.filter((l) => l.id !== id) ?? a)
      toast('Stopped sharing. The link no longer works.')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const saved = savedListLinks()

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Shared lists</h1>
        <p className="mt-1 text-sm text-muted">
          A list anyone with the link can tick off and add to, like a shopping or packing list. They need no account, and can’t see anything else in the app.
        </p>
      </div>

      <section className={card} aria-labelledby="new-list">
        <h2 id="new-list" className="font-semibold">New list</h2>
        <label className="mt-3 block text-sm font-medium">
          Title
          <input value={title} maxLength={MAX_LIST_TITLE} onChange={(e) => setTitle(e.target.value)} placeholder="Weekend trip packing" className={field} />
        </label>
        <label className="mt-3 block text-sm font-medium">
          Items <span className="font-normal text-muted">(optional, one per line)</span>
          <textarea value={lines} onChange={(e) => setLines(e.target.value)} rows={5} className={field} />
        </label>
        {tooMany && <p className="mt-2 text-sm text-red-600 dark:text-red-400">At most {MAX_LIST_ITEMS} items.</p>}
        {tooLong && <p className="mt-2 text-sm text-red-600 dark:text-red-400">Each item can be up to {MAX_ITEM_TITLE} characters.</p>}
        <label className="mt-3 block text-sm font-medium">
          The link works for
          <select value={String(expiry)} onChange={(e) => setExpiry(e.target.value === 'null' ? null : Number(e.target.value))} className={field}>
            {EXPIRY_CHOICES.map((d) => (
              <option key={String(d)} value={String(d)}>{expiryLabel(d)}</option>
            ))}
          </select>
        </label>
        {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <button onClick={create} disabled={busy || !title.trim() || tooMany || tooLong} className="mt-4 min-h-12 w-full rounded-xl bg-accent px-5 font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50 sm:w-auto">
          {busy ? 'Creating…' : 'Create list and link'}
        </button>
        <p className="mt-2 text-xs text-muted">
          Anyone with the link can read, add, tick and remove items until it expires or you stop sharing. Names shown beside changes are typed by each person and are not checked.
        </p>
      </section>

      {made && (
        <section className={`${card} border-accent`} aria-labelledby="made" role="status">
          <h2 id="made" className="font-semibold">Your link</h2>
          <input readOnly value={made} onFocus={(e) => e.currentTarget.select()} aria-label="List link" className={`${field} text-sm`} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => copy(made)} className="min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90">Copy link</button>
            <button onClick={() => send(made, 'Shared list')} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:bg-line/50">Share…</button>
            <a href={made} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center rounded-xl border border-line px-4 text-sm hover:bg-line/50">Open</a>
          </div>
        </section>
      )}

      <section className={card} aria-labelledby="active-lists">
        <h2 id="active-lists" className="font-semibold">Lists you have shared</h2>
        {active === null ? (
          <p className="mt-2 text-sm text-muted">{error ? '' : 'Loading…'}</p>
        ) : active.length === 0 ? (
          <p className="mt-2 text-sm text-muted">None yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {active.map((l) => {
              const expired = l.expiresAt !== null && Date.parse(l.expiresAt) < Date.now()
              return (
                <li key={l.id} className="py-3">
                  <p className="font-medium wrap-anywhere">{l.title}</p>
                  <p className="text-xs text-muted">
                    {l.open} of {l.items} to go · changed {formatShort(l.updatedAt.slice(0, 10))} ·{' '}
                    {expired ? 'expired' : l.expiresAt ? `until ${formatShort(l.expiresAt.slice(0, 10))}` : 'no expiry'}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {saved[l.id] && !expired && (
                      <>
                        <button onClick={() => copy(saved[l.id])} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:bg-line/50">Copy link<span className="sr-only"> for {l.title}</span></button>
                        <a href={saved[l.id]} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center rounded-xl border border-line px-4 text-sm hover:bg-line/50">Open<span className="sr-only"> {l.title}</span></a>
                      </>
                    )}
                    {stopping === l.id ? (
                      <>
                        <button onClick={() => stop(l.id)} className="min-h-11 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:opacity-90">Yes, stop sharing</button>
                        <button onClick={() => setStopping(null)} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:bg-line/50">Keep it</button>
                      </>
                    ) : (
                      <button onClick={() => setStopping(l.id)} className="min-h-11 rounded-xl border border-line px-4 text-sm text-red-600 hover:bg-line/50 dark:text-red-400">Stop sharing<span className="sr-only"> {l.title}</span></button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {active && active.some((l) => !saved[l.id]) && <p className="mt-3 text-xs text-muted">A link can only be copied on the device that made it: the server keeps just a fingerprint of it.</p>}
      </section>
    </div>
  )
}
