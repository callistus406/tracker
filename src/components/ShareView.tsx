'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { addDays, formatShort, isValidISO, today } from '@/lib/dates'
import { buildShare, candidates, EXPIRY_CHOICES, MAX_SHARE_DAYS, MAX_SHARE_TITLE } from '@/lib/share'
import { createShare, listShares, savedLinks, stopSharing, type ShareInfo } from '@/lib/shareClient'
import { syncStatus } from '@/lib/sync'
import { useSnapshot } from '@/lib/useSnapshot'
import type { DailyTarget } from '@/types'
import { useToast } from './Toast'

const field = 'mt-1 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-3 text-base font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/30'
const card = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'
const expiryLabel = (d: number | null) => (d === null ? 'Until I stop sharing' : d === 1 ? '1 day' : `${d} days`)

/** Share a read-only copy of some days by link. Only what is listed under "What will be shared" leaves the app. */
export default function ShareView() {
  const toast = useToast()
  const snap = useSnapshot()
  const [title, setTitle] = useState('My itinerary')
  // Daily and Weekly open this page with their week already chosen (?from=&to=).
  const params = useSearchParams()
  const first = params.get('from')
  const last = params.get('to')
  const [from, setFrom] = useState(isValidISO(first) ? first : today())
  const [to, setTo] = useState(isValidISO(last) ? last : addDays(isValidISO(first) ? first : today(), 6))
  const [notes, setNotes] = useState(false)
  const [links, setLinks] = useState(false)
  const [expiry, setExpiry] = useState<number | null>(7)
  const [left, setLeft] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<{ url: string; expiresAt: string | null } | null>(null)
  const [active, setActive] = useState<ShareInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stopping, setStopping] = useState<string | null>(null)
  const [connected, setConnected] = useState(true)

  const rangeOk = from <= to && to <= addDays(from, MAX_SHARE_DAYS - 1)
  const days = useMemo(() => (snap && rangeOk ? candidates(snap.daily, from, to) : new Map<string, DailyTarget[]>()), [snap, from, to, rangeOk])
  const payload = useMemo(() => (snap && rangeOk ? buildShare(snap.daily, { title, from, to, notes, links, exclude: left }) : null), [snap, title, from, to, notes, links, left, rangeOk])
  const count = payload?.days.reduce((n, d) => n + d.items.length, 0) ?? 0

  const refresh = useCallback(() => {
    listShares().then(setActive).catch((e: Error) => setError(e.message))
  }, [])
  useEffect(() => {
    const ok = syncStatus().connected
    setConnected(ok)
    if (ok) refresh()
  }, [refresh])

  if (!connected) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Share an itinerary</h1>
        <p className={`${card} text-sm`}>
          Links are stored on your server, so sharing needs sync to be connected first.{' '}
          <Link href="/settings/#sync" className="text-accent underline">Connect sync in Settings</Link>.
        </p>
      </div>
    )
  }

  const toggle = (id: string) =>
    setLeft((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const create = async () => {
    if (!payload || !count) return
    setBusy(true)
    setError(null)
    try {
      setMade(await createShare(payload, expiry))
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
  const send = (url: string) => {
    if (navigator.share) void navigator.share({ title, url }).catch(() => {})
    else void copy(url)
  }
  const stop = async (id: string) => {
    try {
      await stopSharing(id)
      setStopping(null)
      setActive((a) => a?.filter((s) => s.id !== id) ?? a)
      if (made && savedLinks()[id] === undefined) setMade(null)
      toast('Stopped sharing. The link no longer works.')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const saved = savedLinks()

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Share an itinerary</h1>
        <p className="mt-1 text-sm text-muted">
          Makes a read-only page for the days you pick. Nothing else in the app can be seen from the link.
        </p>
      </div>

      <section className={card} aria-labelledby="new-share">
        <h2 id="new-share" className="font-semibold">New link</h2>
        <label className="mt-3 block text-sm font-medium">
          Title
          <input value={title} maxLength={MAX_SHARE_TITLE} onChange={(e) => setTitle(e.target.value)} className={field} />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            From
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
          </label>
          <label className="block text-sm font-medium">
            To
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={field} />
          </label>
        </div>
        {!rangeOk && <p className="mt-2 text-sm text-red-600 dark:text-red-400">Pick dates up to {MAX_SHARE_DAYS} days apart, with the end after the start.</p>}

        <fieldset className="mt-4 space-y-2 text-sm">
          <legend className="font-medium">Also include</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} className="size-5 accent-[var(--accent)]" />
            Notes written on each target
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={links} onChange={(e) => setLinks(e.target.checked)} className="size-5 accent-[var(--accent)]" />
            Links on each target
          </label>
          <p className="text-xs text-muted">Status, tags, subtasks, expenses, journal, mood and everything else are never shared.</p>
        </fieldset>

        <label className="mt-4 block text-sm font-medium">
          The link works for
          <select value={String(expiry)} onChange={(e) => setExpiry(e.target.value === 'null' ? null : Number(e.target.value))} className={field}>
            {EXPIRY_CHOICES.map((d) => (
              <option key={String(d)} value={String(d)}>{expiryLabel(d)}</option>
            ))}
          </select>
        </label>

        <h3 className="mt-5 text-sm font-semibold">What will be shared</h3>
        {days.size === 0 ? (
          <p className="mt-1 text-sm text-muted">Nothing is planned in these dates.</p>
        ) : (
          <div className="mt-2 space-y-3">
            {[...days].map(([date, list]) => (
              <div key={date}>
                <p className="text-xs font-semibold tracking-wide text-accent">{formatShort(date)}</p>
                <ul className="mt-1 space-y-1">
                  {list.map((t) => (
                    <li key={t._id}>
                      <label className="flex min-h-11 items-start gap-2 text-sm">
                        <input type="checkbox" checked={!left.has(t._id)} onChange={() => toggle(t._id)} className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" />
                        <span className="min-w-0">
                          <span className="wrap-anywhere">{t.remindAt && <span className="mr-2 tabular-nums text-muted">{t.remindAt}</span>}{t.title}</span>
                          {notes && t.description && <span className="block text-xs text-muted wrap-anywhere">{t.description.slice(0, 120)}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <button
          onClick={create}
          disabled={busy || !count}
          className="mt-4 min-h-12 w-full rounded-xl bg-accent px-5 font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50 sm:w-auto"
        >
          {busy ? 'Creating…' : `Create link for ${count} ${count === 1 ? 'item' : 'items'}`}
        </button>
        <p className="mt-2 text-xs text-muted">Anyone with the link can read it until it expires or you stop sharing. It is a copy: later changes are not shown.</p>
      </section>

      {made && (
        <section className={`${card} border-accent`} aria-labelledby="made" role="status">
          <h2 id="made" className="font-semibold">Your link</h2>
          <input readOnly value={made.url} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" className={`${field} text-sm`} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => copy(made.url)} className="min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90">Copy link</button>
            <button onClick={() => send(made.url)} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:bg-line/50">Share…</button>
            <a href={made.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center rounded-xl border border-line px-4 text-sm hover:bg-line/50">Open</a>
          </div>
        </section>
      )}

      <section className={card} aria-labelledby="active">
        <h2 id="active" className="font-semibold">Links you have shared</h2>
        {active === null ? (
          <p className="mt-2 text-sm text-muted">{error ? '' : 'Loading…'}</p>
        ) : active.length === 0 ? (
          <p className="mt-2 text-sm text-muted">None yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {active.map((s) => {
              const expired = s.expiresAt !== null && Date.parse(s.expiresAt) < Date.now()
              return (
                <li key={s.id} className="py-3">
                  <p className="font-medium wrap-anywhere">{s.title}</p>
                  <p className="text-xs text-muted">
                    {formatShort(s.from)} – {formatShort(s.to)} · {s.items} {s.items === 1 ? 'item' : 'items'} · opened {s.views} {s.views === 1 ? 'time' : 'times'} ·{' '}
                    {expired ? 'expired' : s.expiresAt ? `until ${formatShort(s.expiresAt.slice(0, 10))}` : 'no expiry'}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {saved[s.id] && !expired && (
                      <button onClick={() => copy(saved[s.id])} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:bg-line/50">Copy link</button>
                    )}
                    {stopping === s.id ? (
                      <>
                        <button onClick={() => stop(s.id)} className="min-h-11 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:opacity-90">Yes, stop sharing</button>
                        <button onClick={() => setStopping(null)} className="min-h-11 rounded-xl border border-line px-4 text-sm hover:bg-line/50">Keep it</button>
                      </>
                    ) : (
                      <button onClick={() => setStopping(s.id)} className="min-h-11 rounded-xl border border-line px-4 text-sm text-red-600 hover:bg-line/50 dark:text-red-400">Stop sharing</button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
