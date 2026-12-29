'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { CHANGED_EVENT } from '@/lib/api'
import { pendingChanges, STATUS_EVENT, syncNow, syncStatus } from '@/lib/sync'

interface State {
  error: string | null
  offline: boolean
  pending: number
}

/** Says so when sync has a problem, or changes are waiting while offline. Silent when all is well. */
export function SyncPill() {
  const [s, setS] = useState<State | null>(null)
  useEffect(() => {
    const read = () => {
      const st = syncStatus()
      setS(st.connected ? { error: st.error, offline: !navigator.onLine, pending: pendingChanges() } : null)
    }
    read()
    for (const e of [STATUS_EVENT, CHANGED_EVENT]) window.addEventListener(e, read)
    for (const e of ['online', 'offline']) window.addEventListener(e, read)
    return () => {
      for (const e of [STATUS_EVENT, CHANGED_EVENT]) window.removeEventListener(e, read)
      for (const e of ['online', 'offline']) window.removeEventListener(e, read)
    }
  }, [])

  if (!s || (!s.error && !(s.offline && s.pending > 0))) return null
  const text = s.error ? 'Sync problem' : `Offline · ${s.pending} ${s.pending === 1 ? 'change' : 'changes'} saved on this device`
  return (
    <div role="status" className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-line bg-surface py-1.5 pr-1.5 pl-3 text-xs shadow-lg">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-danger" />
      <span className="min-w-0 truncate font-medium" title={s.error ?? undefined}>{text}</span>
      {!s.offline && (
        <button onClick={() => void syncNow()} className="min-h-8 rounded-full px-3 font-medium text-accent hover:bg-accent-soft">
          Retry
        </button>
      )}
      <Link href="/settings/#sync" className="flex min-h-8 items-center rounded-full px-3 text-muted hover:bg-line/50">
        Details
      </Link>
    </div>
  )
}
