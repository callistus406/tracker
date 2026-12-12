// Turns a pasted or uploaded weekly plan (JSON) into targets for one week. Pure: no storage access,
// so the preview in the dialog and the import itself agree on what is valid.
import type { Link, Status, Subtask } from '@/types'
import { STATUSES } from '@/types'
import { addDays, isValidISO, parseISO, toISO, weekStartOf } from './dates'
import { cleanDuration, cleanTags, cleanUrl, MAX_DURATION, MAX_LINKS, MAX_SUBTASKS } from './records'
import type { TargetInput } from './api'

export const MAX_PLAN_BYTES = 200_000
export const MAX_PLAN_TARGETS = 100
export const MAX_PLAN_WEEKS = 60
const MAX_PLAN_DAYS = 120

/** A target in a plan; `date` is the day it belongs to, when the plan says (or its title says) which. */
export type PlanTarget = TargetInput & { date?: string }

export interface PlanWeek {
  /** Monday of the week the targets go into. */
  week: string
  targets: PlanTarget[]
}

export interface PlanPreview {
  weeks: PlanWeek[]
  /** One line per target that was left out, so the user can fix the file. */
  problems: string[]
}

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/**
 * The date in a title like "Monday, Dec 28, 2026 — Unit economics", or undefined. The weekday has to
 * match the date, so a typo is not silently turned into the wrong day.
 */
export function dateFromTitle(title: string): string | undefined {
  const m = /^\s*([A-Za-z]{3,9})\.?,?\s+([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/.exec(title)
  if (!m) return undefined
  const weekday = DAY_NAMES.findIndex((d) => d.startsWith(m[1].toLowerCase()) && m[1].length >= 3)
  const month = MONTH_NAMES.indexOf(m[2].slice(0, 3).toLowerCase())
  if (weekday < 0 || month < 0) return undefined
  const date = toISO(new Date(Number(m[4]), month, Number(m[3])))
  return isValidISO(date) && parseISO(date).getMonth() === month && parseISO(date).getDay() === weekday ? date : undefined
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

function parseSubtasks(x: unknown, label: string, problems: string[]): Subtask[] {
  if (x === undefined) return []
  if (!Array.isArray(x)) {
    problems.push(`${label}: "subtasks" must be a list`)
    return []
  }
  if (x.length > MAX_SUBTASKS) problems.push(`${label}: only the first ${MAX_SUBTASKS} subtasks are kept`)
  const out: Subtask[] = []
  for (const s of x.slice(0, MAX_SUBTASKS)) {
    // A subtask is either its title, or { title, done }.
    const title = typeof s === 'string' ? s : isObject(s) && typeof s.title === 'string' ? s.title : ''
    if (!title.trim()) continue
    out.push({ id: crypto.randomUUID(), title: title.trim().slice(0, 200), done: isObject(s) && s.done === true })
  }
  return out
}

/** Links are an address, or { url, title }. A bad one is dropped with a note; the target is still imported. */
function parseLinks(x: unknown, label: string, problems: string[]): Link[] {
  if (x === undefined) return []
  if (!Array.isArray(x)) {
    problems.push(`${label}: "links" must be a list`)
    return []
  }
  if (x.length > MAX_LINKS) problems.push(`${label}: only the first ${MAX_LINKS} links are kept`)
  const out: Link[] = []
  for (const l of x.slice(0, MAX_LINKS)) {
    const raw = typeof l === 'string' ? l : isObject(l) ? l.url : undefined
    const url = cleanUrl(raw)
    if (!url) {
      problems.push(`${label}: "${String(raw).slice(0, 60)}" is not a web address (http:// or https://)`)
      continue
    }
    if (out.some((o) => o.url === url)) continue
    const title = isObject(l) && typeof l.title === 'string' ? l.title.trim().slice(0, 100) : ''
    out.push({ url, ...(title && { title }) })
  }
  return out
}

/** A target as the plan describes it, or null (with the reason in `problems`) when it can't be used. */
function parseTarget(x: unknown, n: number, week: string, problems: string[]): PlanTarget | null {
  const raw = typeof x === 'string' ? { title: x } : x
  if (!isObject(raw)) {
    problems.push(`Target ${n}: expected an object or a title`)
    return null
  }
  const title = typeof raw.title === 'string' ? raw.title.trim() : ''
  if (!title || title.length > 200) {
    problems.push(`Target ${n}: "title" must be 1–200 characters`)
    return null
  }
  const label = `Target ${n} (${title.slice(0, 40)})`
  const description = raw.description === undefined ? '' : typeof raw.description === 'string' ? raw.description.trim() : null
  if (description === null || description.length > 1000) {
    problems.push(`${label}: "description" must be text of at most 1000 characters`)
    return null
  }
  if (raw.status !== undefined && !STATUSES.includes(raw.status as Status)) {
    problems.push(`${label}: "status" must be one of ${STATUSES.join(', ')}`)
    return null
  }
  if (raw.durationMin !== undefined && cleanDuration(raw.durationMin) === undefined) {
    problems.push(`${label}: "durationMin" must be a whole number of minutes from 1 to ${MAX_DURATION}`)
    return null
  }
  let date: string | undefined
  if (raw.date !== undefined) {
    if (typeof raw.date !== 'string' || !isValidISO(raw.date)) {
      problems.push(`${label}: "date" must be a date like 2026-12-28`)
      return null
    }
    date = raw.date
  } else {
    // A day named in the title only counts when it is inside the week the target is filed under.
    const named = dateFromTitle(title)
    if (named && named >= week && named <= addDays(week, 6)) date = named
  }
  if (raw.remindAt !== undefined && !(typeof raw.remindAt === 'string' && TIME.test(raw.remindAt))) {
    problems.push(`${label}: "remindAt" must be a time like 09:30`)
    return null
  }
  const tags = cleanTags(raw.tags)
  const subtasks = parseSubtasks(raw.subtasks, label, problems)
  const links = parseLinks(raw.links, label, problems)
  return {
    title,
    description,
    ...(raw.status !== undefined && { status: raw.status as Status }),
    ...(tags.length && { tags }),
    ...(subtasks.length && { subtasks }),
    ...(links.length && { links }),
    ...(raw.durationMin !== undefined && { durationMin: raw.durationMin as number }),
    ...(raw.remindAt !== undefined && { remindAt: raw.remindAt as string }),
    ...(date && { date }),
  }
}

/** The weeks a plan was split into. A plan for one week has one entry. */
function readWeek(raw: unknown, fallback: string, where: string): string {
  if (raw === undefined) return fallback
  if (typeof raw !== 'string' || !isValidISO(raw)) throw new Error(`${where}"week" must be a date like 2026-12-28.`)
  return weekStartOf(raw)
}

function parseWeek(list: unknown[], week: string, problems: string[], prefix: string): PlanWeek | null {
  const own: string[] = []
  if (list.length > MAX_PLAN_TARGETS) own.push(`Only the first ${MAX_PLAN_TARGETS} targets are used.`)
  const targets = list
    .slice(0, MAX_PLAN_TARGETS)
    .map((x, i) => parseTarget(x, i + 1, week, own))
    .filter((t): t is PlanTarget => t !== null)
  problems.push(...own.map((p) => prefix + p))
  return targets.length ? { week, targets } : null
}

/**
 * Accepts any of:
 *  - a list of targets (they go to `fallbackWeek`),
 *  - `{ "week"?: "YYYY-MM-DD", "targets": [...] }` for one week,
 *  - `{ "weeks": [{ "week": "YYYY-MM-DD", "targets": [...] }, ...] }` for several weeks,
 *  - `{ "date": "YYYY-MM-DD", "targets": [...] }` for one day, or `{ "days": [{ "date", "targets" }, ...] }`
 *    for several: every target without its own `date` goes on that day.
 * `week` may be any date in the week. Other fields (plan name, phase, titles…) are ignored.
 * With `fallbackDate` (importing from the Daily page), a plain list goes on that day.
 * Throws when nothing can be imported.
 */
export function parsePlan(text: string, fallbackWeek: string, fallbackDate?: string): PlanPreview {
  if (text.length > MAX_PLAN_BYTES) throw new Error('That plan is too large (max 200 KB).')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('That is not valid JSON. Check for a missing comma or quote.')
  }
  const problems: string[] = []
  const weeks: PlanWeek[] = []

  const onDay = (found: PlanWeek | null, date: string) => found && { ...found, targets: found.targets.map((t) => ({ ...t, date: t.date ?? date })) }

  if (isObject(parsed) && (Array.isArray(parsed.days) || (typeof parsed.date === 'string' && Array.isArray(parsed.targets)))) {
    const days: unknown[] = Array.isArray(parsed.days) ? parsed.days : [parsed]
    if (days.length > MAX_PLAN_DAYS) problems.push(`Only the first ${MAX_PLAN_DAYS} days are used.`)
    days.slice(0, MAX_PLAN_DAYS).forEach((d, i) => {
      const where = days.length > 1 ? `Day ${i + 1}: ` : ''
      if (!isObject(d) || !Array.isArray(d.targets)) throw new Error(`${where}expected an object with a "targets" list.`)
      if (typeof d.date !== 'string' || !isValidISO(d.date)) throw new Error(`${where}"date" must be a date like 2026-12-28.`)
      const found = onDay(parseWeek(d.targets, weekStartOf(d.date), problems, where), d.date)
      if (found) weeks.push(found)
    })
  } else if (isObject(parsed) && Array.isArray(parsed.weeks)) {
    if (parsed.weeks.length > MAX_PLAN_WEEKS) problems.push(`Only the first ${MAX_PLAN_WEEKS} weeks are used.`)
    parsed.weeks.slice(0, MAX_PLAN_WEEKS).forEach((w: unknown, i: number) => {
      const where = `Week ${i + 1}: `
      if (!isObject(w) || !Array.isArray(w.targets)) throw new Error(`${where}expected an object with a "targets" list.`)
      if (w.week === undefined) throw new Error(`${where}each week needs a "week" date like 2026-12-28.`)
      const week = readWeek(w.week, fallbackWeek, where)
      const found = parseWeek(w.targets, week, problems, `${where}`)
      if (found) weeks.push(found)
    })
  } else {
    const list = Array.isArray(parsed) ? parsed : isObject(parsed) ? parsed.targets : undefined
    if (!Array.isArray(list)) throw new Error('Expected a list of targets, an object with a "targets" list, or an object with a "weeks" list.')
    const named = isObject(parsed) && parsed.week !== undefined
    const week = fallbackDate && !named ? weekStartOf(fallbackDate) : readWeek(isObject(parsed) ? parsed.week : undefined, fallbackWeek, '')
    const found = parseWeek(list, week, problems, '')
    const placed = fallbackDate && !named ? onDay(found, fallbackDate) : found
    if (placed) weeks.push(placed)
  }

  if (!weeks.length) throw new Error(problems[0] ?? 'The plan has no targets.')
  // Two entries for the same week are merged, so the duplicate check sees them together.
  const merged = [...weeks.reduce((m, w) => m.set(w.week, [...(m.get(w.week) ?? []), ...w.targets]), new Map<string, PlanTarget[]>())]
  return { weeks: merged.map(([week, targets]) => ({ week, targets })), problems }
}

/** How many targets name a day, so the import can offer to put them on the Daily page. */
export const plannedDayCount = (p: PlanPreview) => p.weeks.reduce((n, w) => n + w.targets.filter((t) => t.date).length, 0)

export const planTargetCount = (p: PlanPreview) => p.weeks.reduce((n, w) => n + w.targets.length, 0)
