// On-device data layer. Everything is read from and written to this browser's localStorage, so the
// app works offline. When sync is set up (see sync.ts), changes are also copied to the server.
import type { Category, DailyTarget, Expense, Status, Summary, WeeklyTarget } from '@/types'
import { CATEGORIES, STATUSES } from '@/types'
import { isValidISO, weekEndOf } from './dates'
import { cleanItem, isMonday, KINDS, recordKey, round2, type Item, type Kind, type SyncRecord } from './records'

export interface TargetInput {
  title: string
  description: string
  status?: Status
  /** Daily only: "HH:MM" reminder time; empty string or null clears it. */
  remindAt?: string | null
}
/** `period` moves the target to another day (daily) or week start (weekly). */
export type UpdateInput = Partial<TargetInput> & { period?: string }

type Collection = 'daily' | 'weekly'
interface DB {
  daily: DailyTarget[]
  weekly: WeeklyTarget[]
  expenses: Expense[]
  /** Deleted items by record key, so that sync does not bring them back. */
  deleted: Record<string, { kind: Kind; id: string; at: string }>
}

/** Fired after the user changes data on this device. */
export const CHANGED_EVENT = 'tt-changed'

const KEY = 'tt-data-v1'
const BACKUP_KEY = 'tt-last-backup'

function readDB(): DB {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '')
    return {
      daily: Array.isArray(d.daily) ? d.daily : [],
      weekly: Array.isArray(d.weekly) ? d.weekly : [],
      expenses: Array.isArray(d.expenses) ? d.expenses : [],
      deleted: d.deleted ?? {},
    }
  } catch {
    return { daily: [], weekly: [], expenses: [], deleted: {} }
  }
}

function writeDB(db: DB, { notify = true } = {}) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db))
  } catch {
    throw new Error('Could not save: this device is out of storage.')
  }
  if (notify) window.dispatchEvent(new Event(CHANGED_EVENT))
}

/** Now, but always later than `prev`, so an edit still wins if another device's clock runs ahead. */
const stamp = (prev?: string) => new Date(Math.max(Date.now(), prev ? Date.parse(prev) + 1 : 0)).toISOString()

function removeItem(kind: Kind, id: string) {
  const db = readDB()
  const items = db[kind] as Item[]
  const item = items.find((x) => x._id === id)
  if (!item) return
  db[kind] = items.filter((x) => x._id !== id) as never
  db.deleted[recordKey(kind, id)] = { kind, id, at: stamp(item.updatedAt) }
  writeDB(db)
}

/** Raw copy of everything stored on this device (used by reminders). */
export const snapshot = (): DB => readDB()

function check(c: Collection, v: Partial<TargetInput>, period?: string) {
  if (v.title !== undefined && (!v.title.trim() || v.title.trim().length > 200)) throw new Error('Title must be 1–200 characters')
  if (v.description !== undefined && v.description.trim().length > 1000) throw new Error('Note is too long (max 1000 characters)')
  if (v.status !== undefined && !STATUSES.includes(v.status)) throw new Error('Invalid status')
  if (v.remindAt && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.remindAt)) throw new Error('Invalid reminder time')
  if (period !== undefined) {
    if (!isValidISO(period)) throw new Error('Invalid date')
    if (c === 'weekly' && !isMonday(period)) throw new Error('A week must start on a Monday')
  }
}

const field = (c: Collection) => (c === 'daily' ? 'date' : 'weekStartDate')
const periodOf = (c: Collection, t: DailyTarget | WeeklyTarget) =>
  c === 'daily' ? (t as DailyTarget).date : (t as WeeklyTarget).weekStartDate

function collection<T extends DailyTarget | WeeklyTarget>(c: Collection) {
  const list = (db: DB) => db[c] as unknown as T[]
  return {
    list: async (key: string): Promise<T[]> => list(readDB()).filter((t) => periodOf(c, t) === key),

    create: async (key: string, v: TargetInput): Promise<T> => {
      check(c, v, key)
      const now = new Date().toISOString()
      const t = {
        _id: crypto.randomUUID(),
        title: v.title.trim(),
        description: (v.description ?? '').trim(),
        status: v.status ?? 'not_started',
        createdAt: now,
        updatedAt: now,
        ...(c === 'daily' ? { date: key, ...(v.remindAt && { remindAt: v.remindAt }) } : { weekStartDate: key, weekEndDate: weekEndOf(key) }),
      } as unknown as T
      const db = readDB()
      list(db).push(t)
      writeDB(db)
      return t
    },

    update: async (id: string, { period, ...v }: UpdateInput): Promise<T> => {
      check(c, v, period)
      const db = readDB()
      const t = list(db).find((x) => x._id === id)
      if (!t) throw new Error('Target not found')
      if (v.title !== undefined) t.title = v.title.trim()
      if (v.description !== undefined) t.description = v.description.trim()
      if (v.status !== undefined) t.status = v.status
      if (c === 'daily' && v.remindAt !== undefined) {
        if (v.remindAt) (t as DailyTarget).remindAt = v.remindAt
        else delete (t as DailyTarget).remindAt
      }
      if (period) {
        ;(t as unknown as Record<string, string>)[field(c)] = period
        if (c === 'weekly') (t as WeeklyTarget).weekEndDate = weekEndOf(period)
      }
      t.updatedAt = stamp(t.updatedAt)
      writeDB(db)
      return t
    },

    remove: async (id: string): Promise<void> => removeItem(c, id),
  }
}

function summarize(c: Collection, filter: (key: string) => boolean = () => true): Summary[] {
  const groups = new Map<string, Summary>()
  for (const t of readDB()[c] as (DailyTarget | WeeklyTarget)[]) {
    const key = periodOf(c, t)
    if (!filter(key)) continue
    const g = groups.get(key) ?? { key, total: 0, completed: 0, inProgress: 0, remaining: 0, percent: 0 }
    g.total++
    if (t.status === 'completed') g.completed++
    if (t.status === 'in_progress') g.inProgress++
    groups.set(key, g)
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      remaining: g.total - g.completed,
      percent: g.total ? Math.round((g.completed / g.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.key.localeCompare(a.key))
}

// ---- Expenses ----

export interface ExpenseInput {
  amount: number
  category: Category
  note: string
  date: string
}

const CATEGORY_IDS: string[] = CATEGORIES.map((c) => c.id)

function checkExpense(v: Partial<ExpenseInput>) {
  if (v.amount !== undefined && (!Number.isFinite(v.amount) || v.amount <= 0 || v.amount > 1e9)) throw new Error('Enter an amount greater than 0')
  if (v.category !== undefined && !CATEGORY_IDS.includes(v.category)) throw new Error('Invalid category')
  if (v.note !== undefined && v.note.trim().length > 200) throw new Error('Note is too long (max 200 characters)')
  if (v.date !== undefined && !isValidISO(v.date)) throw new Error('Invalid date')
}

const newestFirst = (a: Expense, b: Expense) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)

const expenses = {
  /** Expenses dated from..to (inclusive), newest first. */
  list: async (from: string, to: string): Promise<Expense[]> =>
    readDB().expenses.filter((e) => e.date >= from && e.date <= to).sort(newestFirst),

  create: async (v: ExpenseInput): Promise<Expense> => {
    checkExpense(v)
    const now = new Date().toISOString()
    const e: Expense = {
      _id: crypto.randomUUID(),
      amount: round2(v.amount),
      category: v.category,
      note: (v.note ?? '').trim(),
      date: v.date,
      createdAt: now,
      updatedAt: now,
    }
    const db = readDB()
    db.expenses.push(e)
    writeDB(db)
    return e
  },

  update: async (id: string, v: Partial<ExpenseInput>): Promise<Expense> => {
    checkExpense(v)
    const db = readDB()
    const e = db.expenses.find((x) => x._id === id)
    if (!e) throw new Error('Expense not found')
    if (v.amount !== undefined) e.amount = round2(v.amount)
    if (v.category !== undefined) e.category = v.category
    if (v.note !== undefined) e.note = v.note.trim()
    if (v.date !== undefined) e.date = v.date
    e.updatedAt = stamp(e.updatedAt)
    writeDB(db)
    return e
  },

  remove: async (id: string): Promise<void> => removeItem('expenses', id),

  all: async (): Promise<Expense[]> => readDB().expenses.sort(newestFirst),
}

export const api = {
  expenses,
  daily: collection<DailyTarget>('daily'),
  weekly: collection<WeeklyTarget>('weekly'),
  history: {
    daily: async (from?: string, to?: string) =>
      summarize('daily', (k) => (!from || k >= from) && (!to || k <= to)),
    weekly: async () => summarize('weekly'),
  },
}

// ---- Backup / restore ----

export interface BackupInfo {
  daily: number
  weekly: number
  expenses: number
}

export function exportData(): { json: string; counts: BackupInfo } {
  const { daily, weekly, expenses } = readDB()
  const db = { daily, weekly, expenses }
  const json = JSON.stringify({ app: 'target-tracker', version: 1, exportedAt: new Date().toISOString(), ...db }, null, 2)
  try {
    localStorage.setItem(BACKUP_KEY, String(Date.now()))
  } catch {}
  return { json, counts: { daily: db.daily.length, weekly: db.weekly.length, expenses: db.expenses.length } }
}

export const lastBackup = (): number | null => {
  const n = Number(localStorage.getItem(BACKUP_KEY))
  return n || null
}

export const hasData = () => {
  const db = readDB()
  return db.daily.length + db.weekly.length + db.expenses.length > 0
}

/** Merges a backup file into the data on this device (same id = backup wins). */
export function importData(text: string): BackupInfo {
  let parsed: { daily?: unknown; weekly?: unknown; expenses?: unknown }
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('That file is not a valid backup.')
  }
  const read = <T extends Item>(kind: Kind, list: unknown) =>
    (Array.isArray(list) ? list : []).map((x) => cleanItem(kind, x) as T | null).filter((x): x is T => x !== null)
  if (!KINDS.some((k) => k in parsed)) throw new Error('That file is not a Target Tracker backup.')
  const good = {
    daily: read<DailyTarget>('daily', parsed.daily),
    weekly: read<WeeklyTarget>('weekly', parsed.weekly),
    expenses: read<Expense>('expenses', parsed.expenses),
  }

  const db = readDB()
  // Restored items are stamped as new edits, so sync keeps them even if they were deleted since.
  const merge = <T extends Item>(kind: Kind, into: T[], add: T[]) => {
    const byId = new Map(into.map((t) => [t._id, t]))
    for (const t of add) {
      const key = recordKey(kind, t._id)
      byId.set(t._id, { ...t, updatedAt: stamp(db.deleted[key]?.at ?? byId.get(t._id)?.updatedAt) })
      delete db.deleted[key]
    }
    return [...byId.values()]
  }
  const daily = merge('daily', db.daily, good.daily)
  const weekly = merge('weekly', db.weekly, good.weekly)
  const spend = merge('expenses', db.expenses, good.expenses)
  writeDB({ daily, weekly, expenses: spend, deleted: db.deleted })
  return { daily: good.daily.length, weekly: good.weekly.length, expenses: good.expenses.length }
}

// ---- Sync ----

/** Everything on this device, deletions included. */
export function localRecords(): SyncRecord[] {
  const db = readDB()
  return [
    ...KINDS.flatMap((kind) => (db[kind] as Item[]).map((data) => ({ kind, id: data._id, updatedAt: data.updatedAt, data }))),
    ...Object.values(db.deleted).map(({ kind, id, at }) => ({ kind, id, updatedAt: at, data: null })),
  ]
}

/** Applies server records that are newer than this device's copy. Returns whether anything changed. */
export function applyRemote(records: SyncRecord[]): boolean {
  const db = readDB()
  const local = new Map(localRecords().map((r) => [recordKey(r.kind, r.id), r.updatedAt]))
  const newer = records.filter((r) => r.updatedAt > (local.get(recordKey(r.kind, r.id)) ?? ''))
  for (const { kind, id, updatedAt, data } of newer) {
    const rest = (db[kind] as Item[]).filter((x) => x._id !== id)
    db[kind] = (data ? [...rest, data] : rest) as never
    if (data) delete db.deleted[recordKey(kind, id)]
    else db.deleted[recordKey(kind, id)] = { kind, id, at: updatedAt }
  }
  if (!newer.length) return false
  db.daily.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  db.weekly.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  writeDB(db, { notify: false })
  return true
}

/** Asks the browser not to evict this app's data when storage is low. */
export async function requestPersistence() {
  try {
    await navigator.storage?.persist?.()
  } catch {}
}
