'use client'

import { useEffect, useState } from 'react'
import { connect, disconnect, STATUS_EVENT, syncNow, syncStatus, type SyncStatus } from '@/lib/sync'

export function SyncCard() {
  const [s, setS] = useState<SyncStatus | null>(null)
  const [code, setCode] = useState('')

  useEffect(() => {
    const read = () => setS(syncStatus())
    read()
    window.addEventListener(STATUS_EVENT, read)
    return () => window.removeEventListener(STATUS_EVENT, read)
  }, [])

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
    </section>
  )
}
