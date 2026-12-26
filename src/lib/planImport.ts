// Turns a pasted or uploaded weekly plan (JSON) into targets for one week. Pure: no storage access,
// so the preview in the dialog and the import itself agree on what is valid.
import type { Link, Status, Subtask } from '@/types'
import { STATUSES } from '@/types'
import { isValidISO, weekStartOf } from './dates'
import { cleanDuration, cleanTags, cleanUrl, MAX_DURATION, MAX_LINKS, MAX_SUBTASKS } from './records'
import type { TargetInput } from './api'

export const MAX_PLAN_BYTES = 200_000
export const MAX_PLAN_TARGETS = 100

export interface PlanPreview {
  /** Monday of the week the targets go into. */
  week: string
  targets: TargetInput[]
  /** One line per target that was left out, so the user can fix the file. */
  problems: string[]
}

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
function parseTarget(x: unknown, n: number, problems: string[]): TargetInput | null {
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
  }
}

/**
 * Accepts `{ "week": "YYYY-MM-DD", "targets": [...] }` or just the list of targets. `week` may be any
 * date in the week; without it the targets go to `fallbackWeek`. Throws when nothing can be imported.
 */
export function parsePlan(text: string, fallbackWeek: string): PlanPreview {
  if (text.length > MAX_PLAN_BYTES) throw new Error('That plan is too large (max 200 KB).')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('That is not valid JSON. Check for a missing comma or quote.')
  }
  const list = Array.isArray(parsed) ? parsed : isObject(parsed) ? parsed.targets : undefined
  if (!Array.isArray(list)) throw new Error('Expected a list of targets, or an object with a "targets" list.')

  let week = fallbackWeek
  if (isObject(parsed) && parsed.week !== undefined) {
    if (typeof parsed.week !== 'string' || !isValidISO(parsed.week)) throw new Error('"week" must be a date like 2026-12-28.')
    week = weekStartOf(parsed.week)
  }

  const problems: string[] = []
  if (list.length > MAX_PLAN_TARGETS) problems.push(`Only the first ${MAX_PLAN_TARGETS} targets are used.`)
  const targets = list
    .slice(0, MAX_PLAN_TARGETS)
    .map((x, i) => parseTarget(x, i + 1, problems))
    .filter((t): t is TargetInput => t !== null)
  if (!targets.length) throw new Error(problems[0] ?? 'The plan has no targets.')
  return { week, targets, problems }
}
