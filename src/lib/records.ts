// Record shapes shared by the device and the server. Both treat incoming data (backup files, sync
// requests, sync responses) as untrusted and pass it through here.
import type { Category, DailyTarget, Debt, Expense, Link, Mark, Payment, RepeatFreq, Rule, Status, Subtask, Template, TemplateItem, WeeklyTarget } from '@/types'
import { CATEGORIES, STATUSES } from '@/types'
import { addDays, isValidISO, parseISO } from './dates'
import { LEARN_KEY, MAX_LEARN, parseLearn, serializeLearn } from './learn'

export const KINDS = ['daily', 'weekly', 'expenses', 'rules', 'templates', 'marks', 'debts'] as const
export type Kind = (typeof KINDS)[number]
export type Item = DailyTarget | WeeklyTarget | Expense | Rule | Template | Mark | Debt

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

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const FREQS: RepeatFreq[] = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly']
/** Longest journal entry. */
export const MAX_JOURNAL = 4000
/** A planned duration is capped at one day. */
export const MAX_DURATION = 1440
/** A whole number of minutes in range, or undefined. */
export const cleanDuration = (x: unknown): number | undefined =>
  typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= MAX_DURATION ? x : undefined

export const MAX_TAGS = 8
/** Most payments one debt can hold, and the largest amount, as for expenses. */
export const MAX_PAYMENTS = 50
export const MAX_MONEY = 1e9
export const MAX_LINKS = 10

/** A normalised http(s) address, or undefined. Other schemes (javascript:, data:…) are refused. */
export function cleanUrl(x: unknown): string | undefined {
  if (typeof x !== 'string' || x.length > 2000) return undefined
  const raw = x.trim()
  // A bare "example.com/paper" is common when pasting; treat it as https.
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`
  try {
    const u = new URL(withScheme)
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.') ? u.href : undefined
  } catch {
    return undefined
  }
}

/** Valid, unique-by-address links, at most MAX_LINKS. */
export function cleanLinks(x: unknown): Link[] {
  if (!Array.isArray(x)) return []
  const out: Link[] = []
  for (const l of x) {
    const url = cleanUrl(typeof l === 'string' ? l : isObject(l) ? l.url : undefined)
    if (!url || out.some((o) => o.url === url)) continue
    const title = isObject(l) && typeof l.title === 'string' ? l.title.trim().slice(0, 100) : ''
    out.push({ url, ...(title && { title }) })
  }
  return out.slice(0, MAX_LINKS)
}
export const MAX_SUBTASKS = 30

/** Lower-case, no "#", unique, short. */
export function cleanTags(x: unknown): string[] {
  if (!Array.isArray(x)) return []
  const tags = x.filter((t): t is string => typeof t === 'string').map((t) => t.trim().replace(/^#+/, '').toLowerCase().slice(0, 24)).filter(Boolean)
  return [...new Set(tags)].slice(0, MAX_TAGS)
}

export function cleanSubtasks(x: unknown): Subtask[] {
  if (!Array.isArray(x)) return []
  const out: Subtask[] = []
  for (const s of x) {
    if (!isObject(s) || !isId(s.id) || typeof s.title !== 'string' || !s.title.trim()) continue
    out.push({ id: s.id, title: s.title.trim().slice(0, 200), done: s.done === true })
  }
  return out.slice(0, MAX_SUBTASKS)
}

function cleanTemplateItems(x: unknown): TemplateItem[] {
  if (!Array.isArray(x)) return []
  const out: TemplateItem[] = []
  for (const i of x) {
    if (!isObject(i) || typeof i.title !== 'string' || !i.title.trim()) continue
    const tags = cleanTags(i.tags)
    const remindAt = typeof i.remindAt === 'string' && TIME.test(i.remindAt) ? i.remindAt : undefined
    const durationMin = cleanDuration(i.durationMin)
    const links = cleanLinks(i.links)
    out.push({ title: i.title.trim().slice(0, 200), description: text(i.description, 1000), ...(tags.length && { tags }), ...(remindAt && { remindAt }), ...(durationMin && { durationMin }), ...(links.length && { links }) })
  }
  return out.slice(0, 50)
}

/** A copy holding only the known fields, or null if the item is unusable. */
export function cleanItem(kind: Kind, x: unknown): Item | null {
  if (!isObject(x) || !isId(x._id)) return null
  const createdAt = timestamp(x.createdAt) ?? new Date(0).toISOString()
  const base = { _id: x._id, createdAt, updatedAt: timestamp(x.updatedAt) ?? createdAt }

  if (kind === 'marks') {
    const key = date(x.key)
    if (!key || (x.type !== 'rest' && x.type !== 'mood' && x.type !== 'intention' && x.type !== 'journal' && x.type !== 'learn') || x._id !== `${x.type}:${key}`) return null
    const mark: Mark = { ...base, type: x.type, key }
    if (x.type === 'mood') {
      if (typeof x.value !== 'number' || !Number.isInteger(x.value) || x.value < 1 || x.value > 5) return null
      mark.value = x.value
    }
    if (x.type === 'intention') {
      const t = text(x.text, 280).trim()
      if (!t || !isMonday(key)) return null
      mark.text = t
    }
    if (x.type === 'learn') {
      if (key !== LEARN_KEY || typeof x.text !== 'string' || x.text.length > MAX_LEARN) return null
      mark.text = serializeLearn(parseLearn(x.text))
    }
    if (x.type === 'journal') {
      const t = text(x.text, MAX_JOURNAL).trim()
      if (!t) return null
      mark.text = t
    }
    return mark
  }

  if (kind === 'templates') {
    const name = text(x.name, 80).trim()
    const items = cleanTemplateItems(x.items)
    return name && items.length ? ({ ...base, name, items } satisfies Template) : null
  }

  if (kind === 'rules') {
    const start = date(x.startDate)
    const freq = isObject(x.repeat) ? FREQS.find((f) => f === (x.repeat as Record<string, unknown>).freq) : undefined
    const title = text(x.title, 200).trim()
    if (!start || !freq || !title || (x.what !== 'target' && x.what !== 'expense')) return null
    const rawDay = isObject(x.repeat) ? (x.repeat as Record<string, unknown>).day : undefined
    const day = typeof rawDay === 'number' && Number.isInteger(rawDay) ? rawDay : undefined
    if (freq === 'weekly' && !(day !== undefined && day >= 0 && day <= 6)) return null
    if (freq === 'monthly' && !(day !== undefined && day >= 1 && day <= 31)) return null
    const rawMonth = isObject(x.repeat) ? (x.repeat as Record<string, unknown>).month : undefined
    const month = typeof rawMonth === 'number' && Number.isInteger(rawMonth) ? rawMonth : undefined
    if (freq === 'yearly' && !(month !== undefined && month >= 1 && month <= 12 && day !== undefined && day >= 1 && day <= 31)) return null
    const end = date(x.endDate) ?? undefined
    const rule: Rule = {
      ...base,
      what: x.what,
      title,
      description: text(x.description, 1000),
      repeat: { freq, ...((freq === 'weekly' || freq === 'monthly' || freq === 'yearly') && { day }), ...(freq === 'yearly' && { month }) },
      startDate: start,
      ...(end && end >= start && { endDate: end }),
    }
    const tags = cleanTags(x.tags)
    if (tags.length) rule.tags = tags
    if (x.what === 'target') {
      if (typeof x.remindAt === 'string' && TIME.test(x.remindAt)) rule.remindAt = x.remindAt
      const durationMin = cleanDuration(x.durationMin)
      if (durationMin) rule.durationMin = durationMin
      const links = cleanLinks(x.links)
      if (links.length) rule.links = links
      // A bill keeps what it costs, so marking it paid can log the expense.
      if (typeof x.amount === 'number' && Number.isFinite(x.amount) && x.amount > 0 && x.amount <= 1e9) rule.amount = round2(x.amount)
    } else {
      if (typeof x.amount !== 'number' || !Number.isFinite(x.amount) || x.amount <= 0 || x.amount > 1e9) return null
      rule.amount = round2(x.amount)
      rule.category = CATEGORY_IDS.includes(x.category as string) ? (x.category as Category) : 'other'
    }
    return rule
  }

  if (kind === 'debts') {
    const day = date(x.date)
    const person = text(x.person, 80).trim()
    if (!day || !person || typeof x.amount !== 'number' || !Number.isFinite(x.amount) || x.amount <= 0 || x.amount > MAX_MONEY) return null
    const due = date(x.due)
    const payments = (Array.isArray(x.payments) ? x.payments : []).flatMap((p): Payment[] => {
      if (!isObject(p) || !isId(p.id) || !date(p.date) || typeof p.amount !== 'number' || !Number.isFinite(p.amount) || p.amount <= 0 || p.amount > MAX_MONEY) return []
      return [{ id: p.id, amount: round2(p.amount), date: p.date as string }]
    })
    return { ...base, person, amount: round2(x.amount), note: text(x.note, 200), date: day, ...(x.owing === true && { owing: true }), ...(due && due >= day && { due }), ...(payments.length && { payments: payments.slice(0, MAX_PAYMENTS) }) } satisfies Debt
  }

  if (kind === 'expenses') {
    const day = date(x.date)
    if (!day || typeof x.amount !== 'number' || !Number.isFinite(x.amount) || x.amount <= 0 || x.amount > 1e9) return null
    const category = CATEGORY_IDS.includes(x.category as string) ? (x.category as Category) : 'other'
    const ruleId = isId(x.ruleId) ? x.ruleId : undefined
    return { ...base, amount: round2(x.amount), category, note: text(x.note, 200), date: day, ...(ruleId && { ruleId }) }
  }

  if (typeof x.title !== 'string' || !x.title.trim() || !STATUSES.includes(x.status as Status)) return null
  const tags = cleanTags(x.tags)
  const subtasks = cleanSubtasks(x.subtasks)
  const links = cleanLinks(x.links)
  const movedFrom = date(x.movedFrom)
  const focusMin = typeof x.focusMin === 'number' && Number.isInteger(x.focusMin) && x.focusMin > 0 ? Math.min(x.focusMin, 100_000) : undefined
  const durationMin = cleanDuration(x.durationMin)
  const order = typeof x.order === 'number' && Number.isFinite(x.order) && Math.abs(x.order) < 1e15 ? x.order : undefined
  const target = {
    ...base,
    title: x.title.slice(0, 200),
    description: text(x.description, 1000),
    status: x.status as Status,
    ...(tags.length && { tags }),
    ...(subtasks.length && { subtasks }),
    ...(links.length && { links }),
    ...(movedFrom && { movedFrom }),
    ...(focusMin && { focusMin }),
    ...(order !== undefined && { order }),
    ...(durationMin && { durationMin }),
  }
  if (kind === 'daily') {
    const day = date(x.date)
    if (!day) return null
    const remindAt = typeof x.remindAt === 'string' && TIME.test(x.remindAt) ? x.remindAt : undefined
    const goalId = isId(x.goalId) ? x.goalId : undefined
    const ruleId = isId(x.ruleId) ? x.ruleId : undefined
    return { ...target, date: day, ...(remindAt && { remindAt }), ...(x.carry === true && { carry: true }), ...(goalId && { goalId }), ...(ruleId && { ruleId }) }
  }
  const start = date(x.weekStartDate)
  if (!start || !isMonday(start)) return null
  return { ...target, weekStartDate: start, weekEndDate: addDays(start, 6), ...(x.carry === true && { carry: true }) }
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
