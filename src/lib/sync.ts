// Copies changes between this device and the server. The device stays usable without it.
import { applyRemote, localRecords } from './api'
import { addConflicts, findConflicts } from './conflicts'
import { cleanRecord, recordKey, type SyncRecord } from './records'

const PASS_KEY = 'tt-passcode'
/** Versions the server is known to have, so only changes are uploaded. */
const SENT_KEY = 'tt-synced'
const LAST_KEY = 'tt-last-sync'
const BATCH = 500

/** Fired when sync brought in changes from another device. */
export const SYNCED_EVENT = 'tt-pulled'
/** Fired when the status shown in Settings changes. */
export const STATUS_EVENT = 'tt-sync-status'

export interface SyncStatus {
  connected: boolean
  busy: boolean
  last: number | null
  error: string | null
}

let running: Promise<void> | null = null
let again = false
let error: string | null = null

const passcode = () => localStorage.getItem(PASS_KEY)
/** The header for server requests, or null when this device is not connected. */
export const authHeaders = (): Record<string, string> | null => {
  const code = passcode()
  return code ? { Authorization: `Bearer ${encodeURIComponent(code)}` } : null
}
export const syncStatus = (): SyncStatus => ({
  connected: !!passcode(),
  busy: !!running,
  last: Number(localStorage.getItem(LAST_KEY)) || null,
  error,
})
const announce = () => window.dispatchEvent(new Event(STATUS_EVENT))

function sentVersions(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SENT_KEY) ?? '{}')
  } catch {
    return {}
  }
}

async function post(code: string, records: SyncRecord[]): Promise<SyncRecord[]> {
  const res = await fetch('/api/sync/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${encodeURIComponent(code)}` },
    body: JSON.stringify({ records }),
  }).catch(() => {
    throw new Error('Can’t reach the server. Changes will sync later.')
  })
  const body = await res.json().catch(() => null)
  if (!res.ok || !Array.isArray(body?.records)) throw new Error(body?.error ?? 'Sync failed.')
  return body.records.map(cleanRecord).filter((r: SyncRecord | null) => r !== null)
}

async function run() {
  const code = passcode()
  if (!code) return
  const sent = sentVersions()
  const changes = localRecords().filter((r) => sent[recordKey(r.kind, r.id)] !== r.updatedAt)
  let remote: SyncRecord[] = []
  // At least one request, even with nothing to upload, to receive other devices' changes.
  for (let i = 0; i === 0 || i < changes.length; i += BATCH) remote = await post(code, changes.slice(i, i + BATCH))
  if (passcode() !== code) return // disconnected while waiting
  addConflicts(findConflicts(changes, remote)) // before applying, while this device's copies are still known
  const changed = applyRemote(remote)
  localStorage.setItem(SENT_KEY, JSON.stringify(Object.fromEntries(remote.map((r) => [recordKey(r.kind, r.id), r.updatedAt]))))
  localStorage.setItem(LAST_KEY, String(Date.now()))
  if (changed) window.dispatchEvent(new Event(SYNCED_EVENT))
}

/** Syncs if this device is connected. Calls made during a sync queue one more pass. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  if (!passcode()) return Promise.resolve()
  running = (async () => {
    do {
      again = false
      try {
        await run()
        error = null
      } catch (e) {
        error = (e as Error).message
      }
    } while (again)
  })().finally(() => {
    running = null
    announce()
  })
  announce()
  return running
}

/** How many local records the server does not have yet. */
export function pendingChanges(): number {
  const sent = sentVersions()
  return localRecords().filter((r) => sent[recordKey(r.kind, r.id)] !== r.updatedAt).length
}

/** Forgets what the server is known to have, then uploads everything again. */
export function forceFullSync() {
  localStorage.removeItem(SENT_KEY)
  return syncNow()
}

export function connect(code: string) {
  localStorage.setItem(PASS_KEY, code)
  localStorage.removeItem(SENT_KEY)
  error = null
  return syncNow()
}

export function disconnect() {
  for (const k of [PASS_KEY, SENT_KEY, LAST_KEY]) localStorage.removeItem(k)
  error = null
  announce()
}
