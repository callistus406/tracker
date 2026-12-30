// On-device data layer. Everything is read from and written to this browser's localStorage, so the
// app works offline. When sync is set up (see sync.ts), changes are also copied to the server.
import type { Category, DailyTarget, Debt, Expense, Link, Mark, MarkType, Payment, Repeat, Rule, Status, Subtask, Summary, Template, TemplateItem, WeeklyTarget } from '@/types'
import { CATEGORIES, STATUSES } from '@/types'
import { addDays, isValidISO, SOMEDAY, today, weekEndOf, weekStartOf } from './dates'
import { owedOf } from './debts'
import { cleanDuration, cleanItem, cleanLinks, cleanUrl, cleanSubtasks, cleanTags, isMonday, KINDS, MAX_DURATION, MAX_JOURNAL, MAX_LINKS, MAX_PAYMENTS, MAX_SUBTASKS, MAX_TAGS, recordKey, round2, type Item, type Kind, type SyncRecord } from './records'
import { LEARN_KEY, serializeLearn, type LearnState } from './learn'
import { paidExpenseId, payRuleId } from './life'
import { byOrder } from './order'
import type { CalendarEvent } from './ics'
import { dateFromTitle } from './planImport'
import { instances } from './recurrence'
import { SEED_PREFIX, type SeedData } from './seed'

export interface TargetInput {
  title: string
  description: string
  status?: Status
  /** Daily only: "HH:MM" reminder time; empty string or null clears it. */
  remindAt?: string | null
  tags?: string[]
  subtasks?: Subtask[]
  /** Reference links; addresses that are not http(s) are rejected. */
  links?: Link[]
  /** Move to today / this week if still open after its day / week. On unless set to false (and never for the inbox). */
  carry?: boolean
  /** Daily only: the weekly target this contributes to; null clears it. */
  goalId?: string | null
  /** Manual position; set by the reorder actions. */
  order?: number
  /** Planned minutes (1–1440); null clears it. */
  durationMin?: number | null
}
/** Adds minutes of focus time to a target (used by the focus timer). */
export interface FocusInput {
  addFocus?: number
}
/** `period` moves the target to another day (daily) or week start (weekly). */
export type UpdateInput = Partial<TargetInput> & FocusInput & { period?: string }

type Collection = 'daily' | 'weekly'
interface DB {
  daily: DailyTarget[]
  weekly: WeeklyTarget[]
  expenses: Expense[]
  rules: Rule[]
  templates: Template[]
  marks: Mark[]
  debts: Debt[]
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
      rules: Array.isArray(d.rules) ? d.rules : [],
      templates: Array.isArray(d.templates) ? d.templates : [],
      marks: Array.isArray(d.marks) ? d.marks : [],
      debts: Array.isArray(d.debts) ? d.debts : [],
      deleted: d.deleted ?? {},
    }
  } catch {
    return { daily: [], weekly: [], expenses: [], rules: [], templates: [], marks: [], debts: [], deleted: {} }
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

/** Puts a just-removed item back. It is stamped after its deletion record, so it also wins over a copy of that deletion that already synced. */
function restoreItem(kind: Kind, item: Item) {
  const db = readDB()
  const items = db[kind] as Item[]
  if (items.some((x) => x._id === item._id)) return
  const key = recordKey(kind, item._id)
  items.push({ ...item, updatedAt: stamp(db.deleted[key]?.at ?? item.updatedAt) })
  delete db.deleted[key]
  writeDB(db)
}

/** Puts back a copy that sync replaced. Stamped after whatever is stored now, so it wins on the next sync. */
export function restoreRecord(kind: Kind, item: Item) {
  const db = readDB()
  const items = db[kind] as Item[]
  const key = recordKey(kind, item._id)
  const current = items.find((x) => x._id === item._id)
  db[kind] = [...items.filter((x) => x._id !== item._id), { ...item, updatedAt: stamp(current?.updatedAt ?? db.deleted[key]?.at ?? item.updatedAt) }] as never
  delete db.deleted[key]
  writeDB(db)
}

/** Raw copy of everything stored on this device (used by reminders). */
export const snapshot = (): DB => readDB()

function check(c: Collection, v: Partial<TargetInput> & FocusInput, period?: string) {
  if (v.title !== undefined && (!v.title.trim() || v.title.trim().length > 200)) throw new Error('Title must be 1–200 characters')
  if (v.description !== undefined && v.description.trim().length > 1000) throw new Error('Note is too long (max 1000 characters)')
  if (v.status !== undefined && !STATUSES.includes(v.status)) throw new Error('Invalid status')
  if (v.tags !== undefined && (!Array.isArray(v.tags) || v.tags.length > MAX_TAGS)) throw new Error(`Use at most ${MAX_TAGS} tags`)
  if (v.subtasks !== undefined && (!Array.isArray(v.subtasks) || v.subtasks.length > MAX_SUBTASKS)) throw new Error(`Use at most ${MAX_SUBTASKS} subtasks`)
  if (v.durationMin != null && !(Number.isInteger(v.durationMin) && v.durationMin >= 1 && v.durationMin <= MAX_DURATION)) throw new Error(`Duration must be 1–${MAX_DURATION} minutes`)
  if (v.links !== undefined) {
    if (!Array.isArray(v.links) || v.links.length > MAX_LINKS) throw new Error(`Use at most ${MAX_LINKS} links`)
    // A link that does not survive cleaning is a mistake worth telling the user about, not dropping silently.
    if (v.links.some((l) => !cleanUrl(l?.url))) throw new Error('Links must be web addresses starting with http:// or https://')
  }
  if (v.remindAt && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.remindAt)) throw new Error('Invalid reminder time')
  if (period !== undefined) {
    if (!isValidISO(period)) throw new Error('Invalid date')
    if (c === 'weekly' && !isMonday(period)) throw new Error('A week must start on a Monday')
  }
}

/** A target's status follows its checklist: all done = completed, some done = in progress. */
function statusFromSubtasks(prev: Status, subs: Subtask[]): Status {
  if (!subs.length) return prev
  const done = subs.filter((s) => s.done).length
  if (done === subs.length) return 'completed'
  if (done > 0) return 'in_progress'
  return prev === 'completed' ? 'not_started' : prev
}

const field = (c: Collection) => (c === 'daily' ? 'date' : 'weekStartDate')
const periodOf = (c: Collection, t: DailyTarget | WeeklyTarget) =>
  c === 'daily' ? (t as DailyTarget).date : (t as WeeklyTarget).weekStartDate

/**
 * Finishing the target of a bill that has an amount is paying it: the expense is logged (today, since that
 * is when it was paid) and un-finishing takes it back. A bill whose expense is logged automatically on the
 * due day (it has a payment rule) is left alone. The expense id comes from the target, so it is never logged twice.
 */
function billPayment(db: DB, t: DailyTarget) {
  const rule = t.ruleId ? db.rules.find((r) => r._id === t.ruleId) : undefined
  if (!rule?.amount || !rule.tags?.includes('bill') || db.rules.some((r) => r._id === payRuleId(rule._id))) return
  const id = paidExpenseId(t._id)
  const logged = db.expenses.find((e) => e._id === id)
  if (t.status === 'completed' && !logged) {
    const now = new Date().toISOString()
    db.expenses.push({ _id: id, amount: rule.amount, category: 'bills', note: rule.title, date: today(), createdAt: now, updatedAt: now })
    delete db.deleted[recordKey('expenses', id)] // paying again after undoing: the expense is back, not a ghost of the old one
  } else if (t.status !== 'completed' && logged) {
    db.expenses = db.expenses.filter((e) => e._id !== id)
    db.deleted[recordKey('expenses', id)] = { kind: 'expenses', id, at: stamp(logged.updatedAt) }
  }
}

function collection<T extends DailyTarget | WeeklyTarget>(c: Collection) {
  const list = (db: DB) => db[c] as unknown as T[]
  return {
    list: async (key: string): Promise<T[]> => {
      if (c === 'daily') prepareDay(key)
      else if (key >= weekStartOf(today())) prepareDay(today()) // this week or later: bring carried-over weekly targets in
      return list(readDB()).filter((t) => periodOf(c, t) === key).sort(byOrder)
    },

    create: async (key: string, v: TargetInput): Promise<T> => {
      check(c, v, key)
      const tags = cleanTags(v.tags)
      const subtasks = cleanSubtasks(v.subtasks)
      const links = cleanLinks(v.links)
      const now = new Date().toISOString()
      const t = {
        _id: crypto.randomUUID(),
        title: v.title.trim(),
        description: (v.description ?? '').trim(),
        status: v.status ?? (subtasks.length ? statusFromSubtasks('not_started', subtasks) : 'not_started'),
        ...(tags.length && { tags }),
        ...(subtasks.length && { subtasks }),
        ...(links.length && { links }),
        ...(v.durationMin && { durationMin: v.durationMin }),
        ...(v.order !== undefined && { order: v.order }),
        createdAt: now,
        updatedAt: now,
        ...(c === 'daily'
          ? { date: key, ...(v.remindAt && { remindAt: v.remindAt }), ...(v.carry !== false && key !== SOMEDAY && { carry: true }), ...(v.goalId && { goalId: v.goalId }) }
          : { weekStartDate: key, weekEndDate: weekEndOf(key), ...(v.carry !== false && { carry: true }) }),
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
      if (v.addFocus !== undefined) {
        if (!Number.isFinite(v.addFocus) || v.addFocus < 1 || v.addFocus > 600) throw new Error('Invalid focus time')
        t.focusMin = Math.min(100_000, (t.focusMin ?? 0) + Math.round(v.addFocus))
      }
      if (v.durationMin !== undefined) {
        if (v.durationMin) t.durationMin = v.durationMin
        else delete t.durationMin
      }
      if (v.order !== undefined) {
        if (!Number.isFinite(v.order) || Math.abs(v.order) >= 1e15) throw new Error('Invalid position')
        t.order = v.order
      }
      if (v.tags !== undefined) {
        const tags = cleanTags(v.tags)
        if (tags.length) t.tags = tags
        else delete t.tags
      }
      if (v.links !== undefined) {
        const links = cleanLinks(v.links)
        if (links.length) t.links = links
        else delete t.links
      }
      if (v.subtasks !== undefined) {
        const subtasks = cleanSubtasks(v.subtasks)
        if (subtasks.length) t.subtasks = subtasks
        else delete t.subtasks
        if (v.status === undefined) t.status = statusFromSubtasks(t.status, subtasks)
      }
      if (v.carry !== undefined) {
        if (v.carry) t.carry = true
        else delete t.carry
      }
      if (c === 'daily') {
        const d = t as DailyTarget
        if (v.remindAt !== undefined) {
          if (v.remindAt) d.remindAt = v.remindAt
          else delete d.remindAt
        }
        if (v.goalId !== undefined) {
          if (v.goalId) d.goalId = v.goalId
          else delete d.goalId
        }
      }
      if (period && period !== periodOf(c, t)) {
        // Planning an inbox item is not "moving" it from a day.
        if (periodOf(c, t) !== SOMEDAY) t.movedFrom = periodOf(c, t)
        ;(t as unknown as Record<string, string>)[field(c)] = period
        if (c === 'weekly') (t as WeeklyTarget).weekEndDate = weekEndOf(period)
      }
      t.updatedAt = stamp(t.updatedAt)
      if (c === 'daily') billPayment(db, t as DailyTarget)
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
    if (key === SOMEDAY || !filter(key)) continue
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
  list: async (from: string, to: string): Promise<Expense[]> => {
    prepareDay(today()) // so today's recurring expenses exist
    return readDB().expenses.filter((e) => e.date >= from && e.date <= to).sort(newestFirst)
  },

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

// ---- Recurring items and carry-over ----

/** Creates what the rules produce for from..to. Ids are `ruleId:date`, so a deleted or already-synced one is skipped. */
function materialize(db: DB, from: string, to: string): boolean {
  const have = { daily: new Set(db.daily.map((t) => t._id)), expenses: new Set(db.expenses.map((e) => e._id)) }
  const skip = (kind: 'daily' | 'expenses', id: string) => have[kind].has(id) || !!db.deleted[recordKey(kind, id)]
  let changed = false
  for (const rule of db.rules) {
    for (const item of instances(rule, from, to, skip)) {
      if (rule.what === 'target') db.daily.push(item as DailyTarget)
      else db.expenses.push(item as Expense)
      changed = true
    }
  }
  if (changed) db.daily.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return changed
}

/** Open targets marked "carry over" move to today (daily) or this week (weekly) once their day or week has passed. */
function rollOver(db: DB): boolean {
  const day = today()
  const week = weekStartOf(day)
  let changed = false
  for (const t of db.daily) {
    if (!t.carry || t.status === 'completed' || t.date >= day) continue
    t.movedFrom = t.date
    t.date = day
    t.updatedAt = stamp(t.updatedAt)
    changed = true
  }
  for (const t of db.weekly) {
    if (!t.carry || t.status === 'completed' || t.weekStartDate >= week) continue
    t.movedFrom = t.weekStartDate
    t.weekStartDate = week
    t.weekEndDate = weekEndOf(week)
    t.updatedAt = stamp(t.updatedAt)
    changed = true
  }
  return changed
}

/** Brings today (and later days being looked at) up to date. Past days are never touched. */
function prepareDay(date: string) {
  if (date < today()) return
  const db = readDB()
  const moved = date === today() && rollOver(db)
  const made = materialize(db, date, date)
  if (moved || made) writeDB(db, { notify: false })
}

/** Called by the reminder loop so today's recurring targets exist even if no list is open. */
export const ensureToday = () => prepareDay(today())

export interface RuleInput {
  what: Rule['what']
  title: string
  description?: string
  tags?: string[]
  remindAt?: string
  /** Targets only. */
  durationMin?: number
  /** Targets only. */
  links?: Link[]
  amount?: number
  category?: Category
  repeat: Repeat
  startDate: string
  endDate?: string
}

function ruleFrom(v: RuleInput, base: Pick<Rule, '_id' | 'createdAt' | 'updatedAt'>): Rule {
  if (!v.title?.trim()) throw new Error(v.what === 'target' ? 'Give it a title' : 'Add a note, for example “Rent”')
  if (v.what === 'expense' && !(v.amount && v.amount > 0)) throw new Error('Enter an amount greater than 0')
  if (v.endDate && v.endDate < v.startDate) throw new Error('The end date is before the start')
  if (v.durationMin != null && !cleanDuration(v.durationMin)) throw new Error(`Duration must be 1–${MAX_DURATION} minutes`)
  const rule = cleanItem('rules', { ...v, ...base }) as Rule | null
  if (!rule) throw new Error('That repeat is not valid')
  return rule
}

const rules = {
  list: async (): Promise<Rule[]> => [...readDB().rules].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),

  /** `id` lets a caller pair rules (a bill and its payment) by a derived id; otherwise it is random. */
  create: async (v: RuleInput, id: string = crypto.randomUUID()): Promise<Rule> => {
    if (readDB().rules.some((r) => r._id === id)) throw new Error('That already exists')
    const now = new Date().toISOString()
    const rule = ruleFrom(v, { _id: id, createdAt: now, updatedAt: now })
    const db = readDB()
    db.rules.push(rule)
    materialize(db, today(), today())
    writeDB(db)
    return rule
  },

  update: async (id: string, v: RuleInput): Promise<Rule> => {
    const db = readDB()
    const i = db.rules.findIndex((r) => r._id === id)
    if (i < 0) throw new Error('Not found')
    const prev = db.rules[i]
    db.rules[i] = ruleFrom(v, { _id: id, createdAt: prev.createdAt, updatedAt: stamp(prev.updatedAt) })
    materialize(db, today(), today())
    writeDB(db)
    return db.rules[i]
  },

  /** Stops future items. Ones already created stay. */
  remove: async (id: string): Promise<void> => removeItem('rules', id),

  /** Undo for `remove`. */
  restore: async (rule: Rule): Promise<void> => restoreItem('rules', rule),
}

// ---- Templates ----

const templates = {
  list: async (): Promise<Template[]> => [...readDB().templates].sort((a, b) => a.name.localeCompare(b.name)),

  /** Saves the targets of one day as a template. */
  saveFrom: async (name: string, date: string): Promise<Template> => {
    const db = readDB()
    const items: TemplateItem[] = db.daily
      .filter((t) => t.date === date)
      .map((t) => ({ title: t.title, description: t.description, ...(t.tags && { tags: t.tags }), ...(t.remindAt && { remindAt: t.remindAt }), ...(t.durationMin && { durationMin: t.durationMin }), ...(t.links && { links: t.links }) }))
    if (!name.trim()) throw new Error('Give the template a name')
    if (!items.length) throw new Error('This day has no targets to save')
    const now = new Date().toISOString()
    const t = cleanItem('templates', { _id: crypto.randomUUID(), name, items, createdAt: now, updatedAt: now }) as Template | null
    if (!t) throw new Error('Could not save the template')
    db.templates.push(t)
    writeDB(db)
    return t
  },

  /** Adds the template's targets to a day, skipping ones whose title is already there. Returns how many were added. */
  apply: async (id: string, date: string): Promise<number> => {
    check('daily', {}, date)
    const db = readDB()
    const tpl = db.templates.find((x) => x._id === id)
    if (!tpl) throw new Error('Template not found')
    const have = new Set(db.daily.filter((t) => t.date === date).map((t) => t.title.trim().toLowerCase()))
    const now = new Date().toISOString()
    let n = 0
    for (const i of tpl.items) {
      if (have.has(i.title.trim().toLowerCase())) continue
      db.daily.push({ _id: crypto.randomUUID(), title: i.title, description: i.description, status: 'not_started', date, createdAt: now, updatedAt: now, ...(i.tags && { tags: i.tags }), ...(i.remindAt && { remindAt: i.remindAt }), ...(i.durationMin && { durationMin: i.durationMin }), ...(i.links && { links: i.links }) })
      n++
    }
    if (n) writeDB(db)
    return n
  },

  remove: async (id: string): Promise<void> => removeItem('templates', id),

  /** Undo for `remove`. */
  restore: async (template: Template): Promise<void> => restoreItem('templates', template),
}

// ---- Marks: rest days, moods, weekly intentions ----

const markId = (type: MarkType, key: string) => `${type}:${key}`

function saveMark(db: DB, type: MarkType, key: string, extra: { value?: number; text?: string }): Mark {
  const _id = markId(type, key)
  const i = db.marks.findIndex((m) => m._id === _id)
  const rk = recordKey('marks', _id)
  const now = new Date().toISOString()
  // A mark that was cleared earlier must beat its deletion record, or sync would remove it again.
  const updatedAt = stamp(db.deleted[rk]?.at ?? db.marks[i]?.updatedAt)
  delete db.deleted[rk]
  const mark = cleanItem('marks', { _id, type, key, ...extra, createdAt: db.marks[i]?.createdAt ?? now, updatedAt }) as Mark | null
  if (!mark) throw new Error('Invalid value')
  if (i >= 0) db.marks[i] = mark
  else db.marks.push(mark)
  return mark
}

const marks = {
  list: async (): Promise<Mark[]> => [...readDB().marks],

  /** One rest day per Monday–Sunday week, today or earlier. It keeps a streak alive without counting toward it. */
  setRest: async (date: string): Promise<Mark> => {
    if (!isValidISO(date) || date > today()) throw new Error('A rest day has to be today or earlier')
    const db = readDB()
    const week = weekStartOf(date)
    const other = db.marks.find((m) => m.type === 'rest' && m.key !== date && weekStartOf(m.key) === week)
    if (other) throw new Error('You already have a rest day this week')
    const m = saveMark(db, 'rest', date, {})
    writeDB(db)
    return m
  },

  /** 1 (rough) to 5 (great) for a day, today or earlier. */
  setMood: async (date: string, value: number): Promise<Mark> => {
    if (!isValidISO(date) || date > today()) throw new Error('Pick today or an earlier day')
    const db = readDB()
    const m = saveMark(db, 'mood', date, { value })
    writeDB(db)
    return m
  },

  /** A line for the week that starts on `weekStart`; empty text removes it. */
  setIntention: async (weekStart: string, text: string): Promise<void> => {
    if (!isValidISO(weekStart) || !isMonday(weekStart)) throw new Error('A week must start on a Monday')
    if (text.trim().length > 280) throw new Error('Keep it under 280 characters')
    if (!text.trim()) return removeItem('marks', markId('intention', weekStart))
    const db = readDB()
    saveMark(db, 'intention', weekStart, { text })
    writeDB(db)
  },

  /** The Learn role and card progress, kept as one synced record. */
  setLearn: async (state: LearnState): Promise<void> => {
    const db = readDB()
    saveMark(db, 'learn', LEARN_KEY, { text: serializeLearn(state) })
    writeDB(db)
  },

  /** A longer note for a day, today or earlier; empty text removes it. */
  setJournal: async (date: string, text: string): Promise<void> => {
    if (!isValidISO(date) || date > today()) throw new Error('Pick today or an earlier day')
    if (text.trim().length > MAX_JOURNAL) throw new Error(`Keep it under ${MAX_JOURNAL} characters`)
    if (!text.trim()) return removeItem('marks', markId('journal', date))
    const db = readDB()
    saveMark(db, 'journal', date, { text })
    writeDB(db)
  },

  clear: async (type: MarkType, key: string): Promise<void> => removeItem('marks', markId(type, key)),
}

// ---- Search and goals ----

export interface SearchResults {
  daily: DailyTarget[]
  weekly: WeeklyTarget[]
  expenses: Expense[]
}
const LIMIT = 100

/** Plain-text match over titles, notes, tags (#tag) and checklist items; newest first. */
function search(query: string): SearchResults {
  const q = query.trim().toLowerCase()
  const none: SearchResults = { daily: [], weekly: [], expenses: [] }
  if (!q) return none
  const db = readDB()
  const tag = q.startsWith('#') ? q.slice(1) : null
  const hit = (t: DailyTarget | WeeklyTarget) =>
    tag !== null
      ? !!t.tags?.includes(tag)
      : [t.title, t.description, ...(t.tags ?? []), ...(t.subtasks ?? []).map((s) => s.title), ...(t.links ?? []).flatMap((l) => [l.url, l.title ?? ''])].some((x) => x.toLowerCase().includes(q))
  return {
    daily: db.daily.filter(hit).sort((a, b) => b.date.localeCompare(a.date)).slice(0, LIMIT),
    weekly: db.weekly.filter(hit).sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate)).slice(0, LIMIT),
    expenses:
      tag !== null
        ? []
        : db.expenses
            .filter((e) => [e.note, e.category, String(e.amount)].some((x) => x.toLowerCase().includes(q)))
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, LIMIT),
  }
}

/** For each weekly target of the week, how many daily targets point at it and how many are done. */
function goalProgress(weekStart: string): Record<string, { done: number; total: number }> {
  const end = addDays(weekStart, 6)
  const out: Record<string, { done: number; total: number }> = {}
  for (const t of readDB().daily) {
    if (!t.goalId || t.date < weekStart || t.date > end) continue
    const g = (out[t.goalId] ??= { done: 0, total: 0 })
    g.total++
    if (t.status === 'completed') g.done++
  }
  return out
}

// ---- Developer tools (only reachable from the hidden panel) ----

const SEEDED_MARKS = 'tt-seeded-marks'

const dev = {
  /** Size and counts of what is stored on this device. */
  stats: () => {
    const raw = localStorage.getItem(KEY) ?? ''
    const db = readDB()
    const seeded = KINDS.reduce((n, k) => n + (db[k] as Item[]).filter((x) => x._id.startsWith(SEED_PREFIX)).length, 0)
    return {
      bytes: raw.length * 2, // localStorage stores UTF-16
      counts: Object.fromEntries(KINDS.map((k) => [k, (db[k] as Item[]).length])) as Record<Kind, number>,
      deleted: Object.keys(db.deleted).length,
      seeded: seeded + (JSON.parse(localStorage.getItem(SEEDED_MARKS) ?? '[]') as string[]).length,
    }
  },

  /** Adds made-up data. Existing items (same id, or a mood/rest you already set) are left alone. */
  seed: (s: SeedData): number => {
    const db = readDB()
    let added = 0
    const mine = JSON.parse(localStorage.getItem(SEEDED_MARKS) ?? '[]') as string[]
    for (const kind of ['daily', 'weekly', 'expenses', 'rules', 'templates', 'marks'] as const) {
      const have = new Set((db[kind] as Item[]).map((x) => x._id))
      for (const item of s[kind] as Item[]) {
        if (have.has(item._id) || db.deleted[recordKey(kind, item._id)]) continue
        ;(db[kind] as Item[]).push(item)
        if (kind === 'marks') mine.push(item._id)
        added++
      }
    }
    db.daily.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    db.weekly.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    localStorage.setItem(SEEDED_MARKS, JSON.stringify(mine))
    writeDB(db)
    return added
  },

  /** Removes everything the seed added (and recurring items made by the seed's rules). */
  unseed: (): number => {
    const db = readDB()
    const marks = new Set(JSON.parse(localStorage.getItem(SEEDED_MARKS) ?? '[]') as string[])
    let removed = 0
    for (const kind of KINDS) {
      const ours = (x: Item) => x._id.startsWith(SEED_PREFIX) || (kind === 'marks' && marks.has(x._id))
      const items = db[kind] as Item[]
      for (const x of items.filter(ours)) {
        // A deletion record, so a copy that already reached the server cannot come back.
        db.deleted[recordKey(kind, x._id)] = { kind, id: x._id, at: stamp(x.updatedAt) }
        removed++
      }
      db[kind] = items.filter((x) => !ours(x)) as never
    }
    localStorage.removeItem(SEEDED_MARKS)
    writeDB(db)
    return removed
  },

  /** Erases everything on this device (not on the server). */
  wipe: () => {
    localStorage.removeItem(KEY)
    localStorage.removeItem(SEEDED_MARKS)
    window.dispatchEvent(new Event(CHANGED_EVENT))
  },
}

/**
 * Adds a parsed plan's targets to a week, in file order. A title already in that week (any status)
 * is skipped, so importing the same file twice does not duplicate anything.
 */
async function importPlan(week: string, targets: (TargetInput & { date?: string })[], opts: { asDaily?: boolean } = {}): Promise<{ added: number; skipped: number }> {
  const key = (title: string) => title.trim().toLowerCase()
  const db = readDB()
  const seen = new Set(db.weekly.filter((t) => t.weekStartDate === week).map((t) => key(t.title)))
  // With asDaily, a target that names a day goes to that day; the rest stay weekly targets.
  // A target carried over from its day still counts as being on that day, so importing again does not add it twice.
  const seenDaily = new Set(db.daily.flatMap((t) => [`${t.date}|${key(t.title)}`, ...(t.movedFrom ? [`${t.movedFrom}|${key(t.title)}`] : [])]))
  const base = Date.now()
  let added = 0
  for (const { date, ...t } of targets) {
    if (opts.asDaily && date) {
      if (seenDaily.has(`${date}|${key(t.title)}`)) continue
      await api.daily.create(date, { ...t, order: base + added })
      seenDaily.add(`${date}|${key(t.title)}`)
    } else {
      if (seen.has(key(t.title))) continue
      await weeklyApi.create(week, { ...t, order: base + added })
      seen.add(key(t.title))
    }
    added++
  }
  return { added, skipped: targets.length - added }
}

/** Weekly targets whose title names a day inside their own week ("Monday, Dec 28, 2026 — …"). */
export function plannedOnDays(weekly: WeeklyTarget[]): { target: WeeklyTarget; date: string }[] {
  const out: { target: WeeklyTarget; date: string }[] = []
  for (const target of weekly) {
    const date = dateFromTitle(target.title)
    if (date && date >= target.weekStartDate && date <= addDays(target.weekStartDate, 6)) out.push({ target, date })
  }
  return out
}

/**
 * Moves planned weekly targets onto the days they name, in every week, so they show on the Daily page
 * (and its reminders and timer) instead of only in the weekly list. A day that already has a target
 * of the same title keeps its weekly one; ids in `skip` are left alone. Returns what moved and a way
 * to put it all back.
 */
async function placeOnDays(skip: ReadonlySet<string> = new Set()): Promise<{ moved: number; skipped: number; ids: string[]; undo: () => Promise<void> }> {
  const key = (date: string, title: string) => `${date}|${title.trim().toLowerCase()}`
  const planned = plannedOnDays(readDB().weekly).filter((p) => !skip.has(p.target._id))
  const seen = new Set(readDB().daily.flatMap((t) => [key(t.date, t.title), ...(t.movedFrom ? [key(t.movedFrom, t.title)] : [])]))
  const created: string[] = []
  const removed: WeeklyTarget[] = []
  for (const { target: w, date } of planned) {
    if (seen.has(key(date, w.title))) continue
    const d = await api.daily.create(date, {
      title: w.title,
      description: w.description,
      status: w.status,
      ...(w.tags?.length && { tags: w.tags }),
      ...(w.subtasks?.length && { subtasks: w.subtasks }),
      ...(w.links?.length && { links: w.links }),
      ...(w.durationMin && { durationMin: w.durationMin }),
      ...(w.order !== undefined && { order: w.order }),
    })
    created.push(d._id)
    seen.add(key(date, w.title))
    removed.push(w)
    removeItem('weekly', w._id)
  }
  return {
    moved: removed.length,
    skipped: planned.length - removed.length,
    ids: removed.map((w) => w._id),
    undo: async () => {
      for (const id of created) removeItem('daily', id)
      for (const w of removed) restoreItem('weekly', w)
    },
  }
}

/** Adds calendar events as daily targets (start time = reminder, length = planned duration). A same-day, same-title target is skipped. */
async function importEvents(events: CalendarEvent[]): Promise<{ added: number; skipped: number }> {
  const key = (date: string, title: string) => `${date}|${title.trim().toLowerCase()}`
  const seen = new Set(readDB().daily.flatMap((t) => [key(t.date, t.title), ...(t.movedFrom ? [key(t.movedFrom, t.title)] : [])]))
  const base = Date.now()
  let added = 0
  for (const e of events) {
    if (seen.has(key(e.date, e.title))) continue
    await api.daily.create(e.date, {
      title: e.title,
      description: e.description,
      tags: ['calendar'],
      carry: false, // a meeting that has passed is not something to do later
      ...(e.time && { remindAt: e.time }),
      ...(e.durationMin && { durationMin: e.durationMin }),
      ...(e.url && { links: [{ url: e.url }] }),
      order: base + added,
    })
    seen.add(key(e.date, e.title))
    added++
  }
  return { added, skipped: events.length - added }
}

/** Money other people owe the user. Payments are kept on the debt, so partial payments and undo are simple. */
const debts = {
  list: async (): Promise<Debt[]> => [...readDB().debts].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),

  create: async (v: { person: string; amount: number; note?: string; date?: string; due?: string; owing?: boolean }): Promise<Debt> => {
    const now = new Date().toISOString()
    const db = readDB()
    const d = cleanItem('debts', { _id: crypto.randomUUID(), person: v.person, amount: v.amount, note: v.note ?? '', date: v.date ?? today(), due: v.due || undefined, ...(v.owing && { owing: true }), createdAt: now, updatedAt: now }) as Debt | null
    if (!d) throw new Error('Give the person’s name, an amount above zero, and valid dates')
    if (v.due && v.due < d.date) throw new Error('The due date cannot be before the day it was lent')
    db.debts.push(d)
    writeDB(db)
    return d
  },

  update: async (id: string, v: { person?: string; amount?: number; note?: string; due?: string | null; owing?: boolean }): Promise<Debt> => {
    const db = readDB()
    const i = db.debts.findIndex((x) => x._id === id)
    if (i < 0) throw new Error('Debt not found')
    const cur = db.debts[i]
    const next = cleanItem('debts', { ...cur, ...(v.owing !== undefined && { owing: v.owing }), ...(v.person !== undefined && { person: v.person }), ...(v.amount !== undefined && { amount: v.amount }), ...(v.note !== undefined && { note: v.note }), ...(v.due !== undefined && { due: v.due || undefined }) }) as Debt | null
    if (!next) throw new Error('Give the person’s name and an amount above zero')
    if (v.due && v.due < cur.date) throw new Error('The due date cannot be before the day it was lent')
    db.debts[i] = { ...next, updatedAt: stamp(cur.updatedAt) }
    writeDB(db)
    return db.debts[i]
  },

  /** Records money received. It cannot be more than what is still owed. */
  addPayment: async (id: string, amount: number, date: string = today()): Promise<Debt> => {
    const db = readDB()
    const i = db.debts.findIndex((x) => x._id === id)
    if (i < 0) throw new Error('Debt not found')
    const cur = db.debts[i]
    if (!(typeof amount === 'number' && Number.isFinite(amount) && amount > 0)) throw new Error('Enter an amount above zero')
    if (!isValidISO(date)) throw new Error('Invalid date')
    if (round2(amount) > owedOf(cur)) throw new Error(`Only ${owedOf(cur)} is still owed`)
    if ((cur.payments?.length ?? 0) >= MAX_PAYMENTS) throw new Error(`A debt can hold up to ${MAX_PAYMENTS} payments`)
    const payment: Payment = { id: crypto.randomUUID(), amount: round2(amount), date }
    db.debts[i] = { ...cur, payments: [...(cur.payments ?? []), payment], updatedAt: stamp(cur.updatedAt) }
    writeDB(db)
    return db.debts[i]
  },

  removePayment: async (id: string, paymentId: string): Promise<Debt> => {
    const db = readDB()
    const i = db.debts.findIndex((x) => x._id === id)
    if (i < 0) throw new Error('Debt not found')
    const { payments, ...rest } = db.debts[i]
    const left = (payments ?? []).filter((p) => p.id !== paymentId)
    db.debts[i] = { ...rest, ...(left.length && { payments: left }), updatedAt: stamp(rest.updatedAt) }
    writeDB(db)
    return db.debts[i]
  },

  remove: async (id: string): Promise<void> => removeItem('debts', id),

  /** Undo for `remove`. */
  restore: async (debt: Debt): Promise<void> => restoreItem('debts', debt),
}

const weeklyApi = collection<WeeklyTarget>('weekly')

export const api = {
  dev,
  expenses,
  rules,
  templates,
  marks,
  debts,
  search: async (q: string) => search(q),
  goalProgress: async (weekStart: string) => goalProgress(weekStart),
  daily: collection<DailyTarget>('daily'),
  weekly: weeklyApi,
  importPlan,
  importEvents,
  placeOnDays,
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
  rules: number
  templates: number
  marks: number
  debts: number
}

export function exportData(): { json: string; counts: BackupInfo } {
  const { daily, weekly, expenses, rules, templates, marks, debts } = readDB()
  const db = { daily, weekly, expenses, rules, templates, marks, debts }
  const json = JSON.stringify({ app: 'target-tracker', version: 2, exportedAt: new Date().toISOString(), ...db }, null, 2)
  try {
    localStorage.setItem(BACKUP_KEY, String(Date.now()))
  } catch {}
  return { json, counts: { daily: db.daily.length, weekly: db.weekly.length, expenses: db.expenses.length, rules: db.rules.length, templates: db.templates.length, marks: db.marks.length, debts: db.debts.length } }
}

export const lastBackup = (): number | null => {
  const n = Number(localStorage.getItem(BACKUP_KEY))
  return n || null
}

export const hasData = () => {
  const db = readDB()
  return db.daily.length + db.weekly.length + db.expenses.length + db.rules.length + db.templates.length + db.marks.length + db.debts.length > 0
}

/** Merges a backup file into the data on this device (same id = backup wins). */
export function importData(text: string): BackupInfo {
  let parsed: { daily?: unknown; weekly?: unknown; expenses?: unknown; rules?: unknown; templates?: unknown; marks?: unknown; debts?: unknown }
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
    rules: read<Rule>('rules', parsed.rules),
    templates: read<Template>('templates', parsed.templates),
    marks: read<Mark>('marks', parsed.marks),
    debts: read<Debt>('debts', parsed.debts),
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
  const rulesAll = merge('rules', db.rules, good.rules)
  const templatesAll = merge('templates', db.templates, good.templates)
  const marksAll = merge('marks', db.marks, good.marks)
  const debtsAll = merge('debts', db.debts, good.debts)
  writeDB({ daily, weekly, expenses: spend, rules: rulesAll, templates: templatesAll, marks: marksAll, debts: debtsAll, deleted: db.deleted })
  return { daily: good.daily.length, weekly: good.weekly.length, expenses: good.expenses.length, rules: good.rules.length, templates: good.templates.length, marks: good.marks.length, debts: good.debts.length }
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
