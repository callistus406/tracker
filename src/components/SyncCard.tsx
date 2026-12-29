'use client'

import { useEffect, useState } from 'react'
import { restoreRecord } from '@/lib/api'
import { CONFLICT_EVENT, dismissConflict, loadConflicts, type Conflict } from '@/lib/conflicts'
import { connect, disconnect, STATUS_EVENT, syncNow, syncStatus, type SyncStatus } from '@/lib/sync'

export function SyncCard() {
  const [s, setS] = useState<SyncStatus | null>(null)
  const [code, setCode] = useState('')
  const [conflicts, setConflicts] = useState<Conflict[]>([])

  useEffect(() => {
    const read = () => setS(syncStatus())
    read()
    const readConflicts = () => setConflicts(loadConflicts())
    readConflicts()
    window.addEventListener(STATUS_EVENT, read)
    window.addEventListener(CONFLICT_EVENT, readConflicts)
    return () => {
      window.removeEventListener(STATUS_EVENT, read)
      window.removeEventListener(CONFLICT_EVENT, readConflicts)
    }
  }, [])

  const restore = (c: Conflict) => {
    restoreRecord(c.kind, c.mine)
    dismissConflict(c.key)
    void syncNow()
  }

  if (!s) return null
  return (
    <section id="sync" className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="font-semibold">Sync</h2>
      <p className="mt-1 text-sm text-muted">
        Keeps your targets and expenses in your database and on your other devices. The app still works offline.
      </p>
      {s.connected ? (
        <>
          <p className="mt-2 text-xs text-muted" role="status">
            {s.busy ? 'Syncing…' : `Last synced: ${s.last ? new Date(s.last).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'never'}`}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => syncNow()} disabled={s.busy} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-40">
              Sync now
            </button>
            <button
              onClick={() => {
                disconnect()
                setCode('')
              }}
              className="rounded-xl border border-line px-4 py-2.5 text-sm hover:bg-line/50"
            >
              Disconnect
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (code) connect(code)
          }}
          className="mt-4 flex flex-wrap gap-2"
        >
          <input
            type="password"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Passcode"
            aria-label="Passcode"
            autoComplete="current-password"
            className="min-w-0 flex-1 basis-40 rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-accent"
          />
          <button type="submit" disabled={!code} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-40">
            Connect
          </button>
        </form>
      )}
      {s.error && <p className="mt-3 text-sm text-danger" role="alert">{s.error}</p>}
      {conflicts.length > 0 && (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="text-sm font-semibold">Replaced edits</h3>
          <p className="mt-1 text-xs text-muted">Another device changed these after you edited them here. Restore one to put your version back.</p>
          <ul className="mt-3 space-y-2">
            {conflicts.map((c) => (
              <li key={c.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2">
                <span className="min-w-0 flex-1 basis-40 wrap-anywhere text-sm">{c.title}</span>
                <button onClick={() => restore(c)} className="min-h-11 rounded-lg bg-accent-soft px-3 text-sm font-medium text-accent hover:opacity-90">
                  Restore<span className="sr-only"> {c.title}</span>
                </button>
                <button onClick={() => dismissConflict(c.key)} className="min-h-11 rounded-lg px-3 text-sm text-muted hover:bg-line/50">
                  Dismiss<span className="sr-only"> {c.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
