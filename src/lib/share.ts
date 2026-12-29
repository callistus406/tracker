// A shareable itinerary: a read-only snapshot of chosen days, built from a whitelist of fields so nothing
// else about the owner's data can travel with it. Shared by the app (to build and preview) and the server
// (to re-check what it is sent, since a request can say anything).
import type { DailyTarget, Link } from '@/types'
import { addDays, isValidISO } from './dates'
import { byOrder } from './order'
import { cleanLinks } from './records'
import { addMinutes } from './schedule'

export interface ShareItem {
  title: string
  /** "HH:MM" start. */
  time?: string
  endTime?: string
  note?: string
  links?: Link[]
}
export interface ShareDay {
  date: string
  items: ShareItem[]
}
export interface SharePayload {
  title: string
  from: string
  to: string
  days: ShareDay[]
}

export const MAX_SHARE_DAYS = 62
export const MAX_SHARE_ITEMS = 400
export const MAX_SHARE_TITLE = 80
const MAX_ITEM_TITLE = 200
const MAX_NOTE = 600
const MAX_ITEM_LINKS = 5
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
/** How long a link can live, in days; null means until stopped. */
export const EXPIRY_CHOICES: (number | null)[] = [1, 7, 30, 90, null]

// Control characters (including newlines in titles) have no place in shared text.
const oneLine = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const multiLine = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/[ \t]+\n/g, '\n').trim().slice(0, max) : '')

export interface ShareOptions {
  title: string
  from: string
  to: string
  /** Include each target's note. Off unless asked. */
  notes?: boolean
  /** Include each target's links. Off unless asked. */
  links?: boolean
  /** Targets left out, by id. */
  exclude?: ReadonlySet<string>
}

/** Daily targets that could be shared for a range, in the order they would appear. */
export function candidates(daily: DailyTarget[], from: string, to: string): Map<string, DailyTarget[]> {
  const byDay = new Map<string, DailyTarget[]>()
  for (const t of daily) {
    if (t.date < from || t.date > to) continue
    byDay.set(t.date, [...(byDay.get(t.date) ?? []), t])
  }
  for (const [date, list] of byDay) {
    const timed = list.filter((t) => t.remindAt).sort((a, b) => a.remindAt!.localeCompare(b.remindAt!) || byOrder(a, b))
    byDay.set(date, [...timed, ...list.filter((t) => !t.remindAt).sort(byOrder)])
  }
  return new Map([...byDay].sort(([a], [b]) => a.localeCompare(b)))
}

export function buildShare(daily: DailyTarget[], o: ShareOptions): SharePayload {
  const days: ShareDay[] = []
  for (const [date, list] of candidates(daily, o.from, o.to)) {
    const items: ShareItem[] = []
    for (const t of list) {
      if (o.exclude?.has(t._id)) continue
      const note = o.notes ? multiLine(t.description, MAX_NOTE) : ''
      const links = o.links ? cleanLinks(t.links).slice(0, MAX_ITEM_LINKS) : []
      items.push({
        title: oneLine(t.title, MAX_ITEM_TITLE),
        ...(t.remindAt && { time: t.remindAt, ...(t.durationMin && { endTime: addMinutes(t.remindAt, t.durationMin) }) }),
        ...(note && { note }),
        ...(links.length && { links }),
      })
    }
    if (items.length) days.push({ date, items })
  }
  return { title: oneLine(o.title, MAX_SHARE_TITLE) || 'Itinerary', from: o.from, to: o.to, days }
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** The payload rebuilt from known fields only, or null when it is not a valid itinerary. */
export function cleanShare(x: unknown): SharePayload | null {
  if (!isObject(x) || !Array.isArray(x.days)) return null
  const { from, to } = x
  if (typeof from !== 'string' || typeof to !== 'string' || !isValidISO(from) || !isValidISO(to) || from > to) return null
  if (to > addDays(from, MAX_SHARE_DAYS - 1)) return null
  const days: ShareDay[] = []
  let count = 0
  for (const d of x.days) {
    if (!isObject(d) || typeof d.date !== 'string' || !isValidISO(d.date) || d.date < from || d.date > to || !Array.isArray(d.items)) return null
    if (days.some((o) => o.date === d.date)) return null
    const items: ShareItem[] = []
    for (const i of d.items) {
      if (!isObject(i)) return null
      const title = oneLine(i.title, MAX_ITEM_TITLE)
      if (!title) continue
      const time = typeof i.time === 'string' && TIME.test(i.time) ? i.time : undefined
      const endTime = time && typeof i.endTime === 'string' && TIME.test(i.endTime) && i.endTime >= time ? i.endTime : undefined
      const note = multiLine(i.note, MAX_NOTE)
      const links = cleanLinks(i.links).slice(0, MAX_ITEM_LINKS)
      items.push({ title, ...(time && { time }), ...(endTime && { endTime }), ...(note && { note }), ...(links.length && { links }) })
    }
    count += items.length
    if (count > MAX_SHARE_ITEMS) return null
    if (items.length) days.push({ date: d.date, items })
  }
  if (!days.length) return null
  days.sort((a, b) => a.date.localeCompare(b.date))
  return { title: oneLine(x.title, MAX_SHARE_TITLE) || 'Itinerary', from, to, days }
}

/** Tokens are 24 random bytes as base64url (32 characters); anything else cannot be a real link. */
export const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/
