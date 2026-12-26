'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { clockOffset, DEV_KEY, formatLong, now, setClockOffset, today } from '@/lib/dates'
import { makeSeed } from '@/lib/seed'
import { forceFullSync, pendingChanges, STATUS_EVENT, syncNow, syncStatus, type SyncStatus } from '@/lib/sync'
import { useToast } from './Toast'

const card = 'rounded-2xl border border-dashed border-warn bg-surface p-5'
const btn = 'rounded-xl border border-line px-4 py-2.5 text-sm hover:bg-line/50 disabled:opacity-40'
const DAY_MS = 86_400_000

const kb = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`)
const pad = (n: number) => String(n).padStart(2, '0')
const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Developer tools: look at what is stored, load test data, and change what "today" is. */
export function DevPanel({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [stats, setStats] = useState<ReturnType<typeof api.dev.stats> | null>(null)
  const [sync, setSync] = useState<SyncStatus | null>(null)
  const [pending, setPending] = useState(0)
  const [quota, setQuota] = useState<{ usage: number; quota: number } | null>(null)
  const [days, setDays] = useState(90)
  const [armed, setArmed] = useState(false)
  const [clock, setClock] = useState('')

  const refresh = () => {
    setStats(api.dev.stats())
    setSync(syncStatus())
    setPending(pendingChanges())
  }
  useEffect(() => {
    refresh()
    setClock(localInput(now()))
    navigator.storage?.estimate?.().then((e) => setQuota({ usage: e.usage ?? 0, quota: e.quota ?? 0 })).catch(() => {})
    window.addEventListener(STATUS_EVENT, refresh)
    return () => window.removeEventListener(STATUS_EVENT, refresh)
  }, [])
  // Disarm the wipe button if it is not confirmed quickly.
  useEffect(() => {
    if (!armed) return
    const id = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(id)
  }, [armed])

  const travel = (ms: number) => {
    setClockOffset(ms)
    location.reload() // every screen reads "today" when it renders
  }

  const connected = !!sync?.connected
  const offset = clockOffset()

  return (
    <section className={card} aria-labelledby="dev" id="dev">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="dev" className="font-semibold">Developer tools</h2>
          <p className="text-xs text-muted">Hidden by default. Only changes this device.</p>
        </div>
        <button
          onClick={() => {
            setClockOffset(0)
            try {
              localStorage.removeItem(DEV_KEY)
            } catch {}
            onClose()
            if (offset) location.reload()
          }}
          className="shrink-0 rounded-xl px-3 py-2 text-sm text-muted hover:bg-line/50"
        >
          Turn off
        </button>
      </div>

      <h3 className="mt-5 text-sm font-medium">Storage</h3>
      {stats && (
        <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
          {Object.entries(stats.counts).map(([k, n]) => (
            <div key={k} className="flex justify-between gap-2"><dt className="text-muted">{k}</dt><dd className="tabular-nums">{n}</dd></div>
          ))}
          <div className="flex justify-between gap-2"><dt className="text-muted">deleted</dt><dd className="tabular-nums">{stats.deleted}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">seeded</dt><dd className="tabular-nums">{stats.seeded}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">data size</dt><dd className="tabular-nums">{kb(stats.bytes)}</dd></div>
        </dl>
      )}
      <p className="mt-1 text-xs text-muted">
        localStorage holds about 5 MB per site.
        {quota && ` The browser reports ${kb(quota.usage)} used of ${kb(quota.quota)} overall.`}
      </p>

      <h3 className="mt-5 text-sm font-medium">Sync</h3>
      <p className="mt-1 text-sm">
        {connected ? 'Connected' : 'Not connected'}
        {connected && ` · ${pending} not uploaded yet`}
        {sync?.last && ` · last ${new Date(sync.last).toLocaleTimeString()}`}
      </p>
      {sync?.error && <p className="mt-1 text-sm text-danger">{sync.error}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button className={btn} disabled={!connected || sync?.busy} onClick={() => syncNow().then(refresh)}>Sync now</button>
        <button className={btn} disabled={!connected || sync?.busy} onClick={() => forceFullSync().then(refresh)}>Upload everything again</button>
        <button className={btn} onClick={refresh}>Refresh</button>
      </div>

      <h3 className="mt-5 text-sm font-medium">Time travel</h3>
      <p className="mt-1 text-sm">
        {offset ? `Pretending it is ${formatLong(today())}, ${now().toTimeString().slice(0, 5)}` : 'Using the real clock'}
      </p>
      <p className="text-xs text-muted">
        Changes what “today” is for targets, streaks, recurring items, reminders and the greeting. Saved edits are still stamped with the real time.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          type="datetime-local"
          value={clock}
          onChange={(e) => setClock(e.target.value)}
          aria-label="Pretend it is"
          className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-accent sm:text-sm"
        />
        <button className={btn} disabled={!clock} onClick={() => travel(new Date(clock).getTime() - Date.now())}>Set</button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className={btn} onClick={() => travel(offset - DAY_MS)}>− 1 day</button>
        <button className={btn} onClick={() => travel(offset + DAY_MS)}>+ 1 day</button>
        <button className={btn} onClick={() => travel(offset + 7 * DAY_MS)}>+ 1 week</button>
        <button className={btn} disabled={!offset} onClick={() => travel(0)}>Back to now</button>
      </div>

      <h3 className="mt-5 text-sm font-medium">Test data</h3>
      <p className="mt-1 text-xs text-muted">
        Fills the days before today with targets, checklists, expenses, moods, rest days, weekly targets, two recurring rules and a template.
        The same data every time. It is removed completely with “Remove test data”.
      </p>
      {connected && <p className="mt-1 text-sm text-warn">Disconnect sync first, so test data does not reach your real database.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Days of test data" className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-accent sm:text-sm">
          {[30, 90, 180, 365].map((d) => (
            <option key={d} value={d}>{d} days</option>
          ))}
        </select>
        <button
          className={btn}
          disabled={connected}
          onClick={() => {
            const n = api.dev.seed(makeSeed(today(), days))
            toast(n ? `Added ${n} test items` : 'Test data is already there')
            refresh()
          }}
        >
          Load test data
        </button>
        <button
          className={btn}
          disabled={!stats?.seeded}
          onClick={() => {
            toast(`Removed ${api.dev.unseed()} test items`)
            refresh()
          }}
        >
          Remove test data
        </button>
      </div>

      <h3 className="mt-5 text-sm font-medium">Danger</h3>
      <button
        className={`mt-1 rounded-xl border px-4 py-2.5 text-sm ${armed ? 'border-danger bg-danger text-white' : 'border-danger text-danger hover:bg-danger/10'}`}
        onClick={() => {
          if (!armed) return setArmed(true)
          api.dev.wipe()
          setArmed(false)
          toast('Erased everything on this device')
          refresh()
        }}
      >
        {armed ? 'Tap again to erase everything here' : 'Erase all data on this device'}
      </button>
      <p className="mt-1 text-xs text-muted">With sync connected, the next sync brings back what is on the server.</p>
    </section>
  )
}

/** A reminder that time travel is on, with a way out. Renders nothing otherwise. */
export function DevBanner() {
  const [offset, setOffset] = useState(0)
  useEffect(() => setOffset(clockOffset()), [])
  if (!offset) return null
  return (
    <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-warn bg-warn-soft py-1.5 pr-1.5 pl-3 text-xs text-warn shadow-lg md:bottom-4 md:left-64">
      <span aria-hidden>⏱</span>
      <span>Time travel: {formatLong(today())}, {now().toTimeString().slice(0, 5)}</span>
      <button
        onClick={() => {
          setClockOffset(0)
          location.reload()
        }}
        className="rounded-full bg-warn px-2.5 py-1 font-medium text-page"
      >
        Reset
      </button>
    </div>
  )
}
