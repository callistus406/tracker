// Spaced repetition for the Learn section. Pure functions over a plain progress object;
// the small load/save helpers at the bottom are the only code that touches storage.
import { addDays, isValidISO } from './dates'
import { isRole, type Entry, type EntryKind, type Role } from './vocab'

/** Days until the next review, by box. A card climbs one box each time it is remembered. */
export const INTERVALS = [0, 1, 2, 4, 8, 16]
export const MAX_BOX = INTERVALS.length - 1
/** From this box on a card counts as learned. */
export const LEARNED_BOX = 3

export interface Card {
  box: number
  /** First day (YYYY-MM-DD) it is due again. */
  due: string
}
export type Progress = Record<string, Card>

/** Whole days since 1970 for a calendar date, independent of time zone and daylight saving. */
function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
}

/** The same entry for everyone on a given day, cycling through the list. */
export function dailyPick(entries: Entry[], role: Role, kind: EntryKind, date: string): Entry | undefined {
  const pool = entries.filter((e) => e.role === role && e.kind === kind)
  return pool.length ? pool[((dayNumber(date) % pool.length) + pool.length) % pool.length] : undefined
}

/** Records one answer. Remembered moves the card up a box; forgotten sends it back to box 0. */
export function grade(progress: Progress, id: string, known: boolean, date: string): Progress {
  const box = known ? Math.min(MAX_BOX, (progress[id]?.box ?? 0) + 1) : 0
  return { ...progress, [id]: { box, due: addDays(date, known ? INTERVALS[box] : 0) } }
}

const isDue = (c: Card | undefined, date: string) => !!c && c.due <= date

export interface Counts {
  due: number
  fresh: number
  learned: number
  total: number
}

export function counts(entries: Entry[], progress: Progress, date: string): Counts {
  let due = 0
  let fresh = 0
  let learned = 0
  for (const e of entries) {
    const c = progress[e.id]
    if (!c) fresh++
    else {
      if (isDue(c, date)) due++
      if (c.box >= LEARNED_BOX) learned++
    }
  }
  return { due, fresh, learned, total: entries.length }
}

/** Today's session: reviews that are due (weakest first), then new cards, up to `limit`. */
export function buildQueue(entries: Entry[], progress: Progress, date: string, limit = 10, newLimit = 5): Entry[] {
  const due = entries
    .filter((e) => isDue(progress[e.id], date))
    .sort((a, b) => progress[a.id].box - progress[b.id].box || progress[a.id].due.localeCompare(progress[b.id].due))
  const fresh = entries.filter((e) => !progress[e.id]).slice(0, newLimit)
  return [...due, ...fresh].slice(0, limit)
}

/** Keeps only well-formed cards, so a hand-edited or older value cannot break the screen. */
export function cleanProgress(raw: unknown): Progress {
  const out: Progress = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [id, c] of Object.entries(raw as Record<string, unknown>)) {
    const card = c as Partial<Card> | null
    if (card && Number.isInteger(card.box) && card.box! >= 0 && card.box! <= MAX_BOX && isValidISO(card.due ?? null)) {
      out[id] = { box: card.box!, due: card.due! }
    }
  }
  return out
}

// ---- Storage (per device; not part of sync or backups) ----

const ROLE_KEY = 'tt-learn-role'
const PROGRESS_KEY = 'tt-learn-progress'

export function loadRole(): Role | null {
  try {
    const r = localStorage.getItem(ROLE_KEY)
    return isRole(r) ? r : null
  } catch {
    return null
  }
}

export function saveRole(role: Role) {
  try {
    localStorage.setItem(ROLE_KEY, role)
  } catch {}
}

export function loadProgress(): Progress {
  try {
    return cleanProgress(JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}'))
  } catch {
    return {}
  }
}

export function saveProgress(progress: Progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress))
  } catch {}
}
