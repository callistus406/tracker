// Record shapes shared by the device and the server. Both treat incoming data (backup files, sync
// requests, sync responses) as untrusted and pass it through here.
import type { Category, DailyTarget, Expense, Status, WeeklyTarget } from '@/types'
import { CATEGORIES, STATUSES } from '@/types'
import { addDays, isValidISO, parseISO } from './dates'

export const KINDS = ['daily', 'weekly', 'expenses'] as const
export type Kind = (typeof KINDS)[number]
export type Item = DailyTarget | WeeklyTarget | Expense

/** One synced change; `data: null` means the item was deleted at `updatedAt`. */
export interface SyncRecord {
  kind: Kind
  id: string
  updatedAt: string
  data: Item | null
}

export const recordKey = (kind: Kind, id: string) => `${kind}:${id}`

const CATEGORY_IDS: string[] = CATEGORIES.map((c) => c.id)
export const round2 = (n: number) => Math.round(n * 100) / 100
export const isMonday = (s: string) => parseISO(s).getDay() === 1

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isId = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 100
const text = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '')
/** Normalised so that timestamps compare correctly as strings. */
const timestamp = (x: unknown) => {
  const ms = typeof x === 'string' ? Date.parse(x) : NaN
  return Number.isNaN(ms) ? null : new Date(ms).toISOString()
}
const date = (x: unknown) => (typeof x === 'string' && isValidISO(x) ? x : null)

/** A copy holding only the known fields, or null if the item is unusable. */
export function cleanItem(kind: Kind, x: unknown): Item | null {
  if (!isObject(x) || !isId(x._id)) return null
  const createdAt = timestamp(x.createdAt) ?? new Date(0).toISOString()
  const base = { _id: x._id, createdAt, updatedAt: timestamp(x.updatedAt) ?? createdAt }

  if (kind === 'expenses') {
    const day = date(x.date)
    if (!day || typeof x.amount !== 'number' || !Number.isFinite(x.amount) || x.amount <= 0 || x.amount > 1e9) return null
    const category = CATEGORY_IDS.includes(x.category as string) ? (x.category as Category) : 'other'
    return { ...base, amount: round2(x.amount), category, note: text(x.note, 200), date: day }
  }

  if (typeof x.title !== 'string' || !x.title.trim() || !STATUSES.includes(x.status as Status)) return null
  const target = { ...base, title: x.title.slice(0, 200), description: text(x.description, 1000), status: x.status as Status }
  if (kind === 'daily') {
    const day = date(x.date)
    if (!day) return null
    const remindAt = typeof x.remindAt === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.remindAt) ? x.remindAt : undefined
    return { ...target, date: day, ...(remindAt && { remindAt }) }
  }
  const start = date(x.weekStartDate)
  if (!start || !isMonday(start)) return null
  return { ...target, weekStartDate: start, weekEndDate: addDays(start, 6) }
}

export function cleanRecord(x: unknown): SyncRecord | null {
  if (!isObject(x) || !KINDS.includes(x.kind as Kind) || !isId(x.id)) return null
  const kind = x.kind as Kind
  const updatedAt = timestamp(x.updatedAt)
  if (!updatedAt) return null
  if (x.data === null) return { kind, id: x.id, updatedAt, data: null }
  const data = cleanItem(kind, x.data)
  return data && data._id === x.id ? { kind, id: x.id, updatedAt, data: { ...data, updatedAt } } : null
}
