// When sync lets another device's edit replace one made here, the replaced copy is kept so it can be restored.
import { recordKey, type Item, type Kind, type SyncRecord } from './records'

const KEY = 'tt-conflicts'
/** Oldest are dropped past this, so the list can never grow without bound. */
export const MAX_CONFLICTS = 20
export const CONFLICT_EVENT = 'tt-conflicts'

export interface Conflict {
  key: string
  kind: Kind
  /** What this device had, which is no longer what the app shows. */
  mine: Item
  title: string
  /** When the replacement was noticed (ms). */
  at: number
}

/** A short name for a record, for the list and the toast. */
export function labelOf(kind: Kind, data: Item): string {
  if ('title' in data && data.title) return data.title
  if ('person' in data && data.person) return data.owing ? `your debt to ${data.person}` : `${data.person}’s debt`
  if ('note' in data && data.note) return data.note
  if ('text' in data && data.text) return data.text
  return kind === 'marks' ? 'a note' : 'an item'
}

const sameContent = (a: Item, b: Item) => JSON.stringify({ ...a, updatedAt: '' }) === JSON.stringify({ ...b, updatedAt: '' })

/**
 * Edits made here and not yet uploaded, which the server answered with a different, newer version.
 * A deletion made here has nothing to restore, so only edits count.
 */
export function findConflicts(uploaded: SyncRecord[], remote: SyncRecord[], now = Date.now()): Conflict[] {
  const theirs = new Map(remote.map((r) => [recordKey(r.kind, r.id), r]))
  const found: Conflict[] = []
  for (const mine of uploaded) {
    if (!mine.data) continue
    const key = recordKey(mine.kind, mine.id)
    const other = theirs.get(key)
    if (!other || other.updatedAt <= mine.updatedAt) continue
    if (other.data && sameContent(mine.data, other.data)) continue
    found.push({ key, kind: mine.kind, mine: mine.data, title: labelOf(mine.kind, mine.data), at: now })
  }
  return found
}

export function loadConflicts(): Conflict[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((c) => c && typeof c.key === 'string' && c.mine && typeof c.mine === 'object') : []
  } catch {
    return []
  }
}

function save(list: Conflict[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_CONFLICTS)))
  } catch {} // The copy is a convenience; running out of space must not break sync.
  window.dispatchEvent(new Event(CONFLICT_EVENT))
}

/** Newest first; a record that conflicts again replaces its earlier entry. */
export function addConflicts(found: Conflict[]) {
  if (!found.length) return
  const keys = new Set(found.map((c) => c.key))
  save([...found, ...loadConflicts().filter((c) => !keys.has(c.key))])
}

export function dismissConflict(key: string) {
  save(loadConflicts().filter((c) => c.key !== key))
}
