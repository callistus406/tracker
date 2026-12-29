// All dates are "YYYY-MM-DD" calendar-day strings in the user's local time.
const pad = (n: number) => String(n).padStart(2, '0')

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const isValidISO = (s: string | null): s is string =>
  !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(parseISO(s)) === s

// ---- Developer clock ----
// With developer tools on, "now" can be shifted so dates, streaks, recurring items and reminders can
// be tested without changing the device clock. Only calendar logic uses it: records are still stamped
// with the real time, so edits made while time-travelling sort correctly when synced.
/**
 * Where targets that have no day yet (the inbox) are kept. It is far in the future so they stay out of every day list,
 * history and streak, and it is skipped by the totals that read all days.
 */
export const SOMEDAY = '2099-12-31'

export const DEV_KEY = 'tt-dev'
const OFFSET_KEY = 'tt-dev-offset'
let offset: number | null = null

export const devEnabled = () => typeof localStorage !== 'undefined' && localStorage.getItem(DEV_KEY) === '1'

/** Milliseconds added to the real clock; always 0 unless developer tools are on. */
export function clockOffset(): number {
  if (offset === null) {
    offset = 0
    try {
      const n = Number(localStorage.getItem(OFFSET_KEY))
      if (devEnabled() && Number.isFinite(n)) offset = n
    } catch {}
  }
  return offset
}

export function setClockOffset(ms: number) {
  offset = ms
  try {
    if (ms) localStorage.setItem(OFFSET_KEY, String(ms))
    else localStorage.removeItem(OFFSET_KEY)
  } catch {}
}

/** The current moment as the app sees it. */
export const now = () => new Date(Date.now() + clockOffset())

export const today = () => toISO(now())

export function addDays(s: string, n: number): string {
  const d = parseISO(s)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

/** Monday of the week containing `s` (weeks run Monday–Sunday). */
export function weekStartOf(s: string): string {
  const d = parseISO(s)
  return addDays(s, -((d.getDay() + 6) % 7))
}

export const weekEndOf = (weekStart: string) => addDays(weekStart, 6)
export const currentWeekStart = () => weekStartOf(today())

/** ISO-8601 week number (the week containing Thursday decides the year). */
export function weekNumber(weekStart: string): number {
  const thursday = parseISO(addDays(weekStart, 3))
  const jan1 = new Date(thursday.getFullYear(), 0, 1)
  const days = Math.round((thursday.getTime() - jan1.getTime()) / 86400000)
  return Math.floor(days / 7) + 1
}

export const formatLong = (s: string) =>
  parseISO(s).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

export const formatShort = (s: string) =>
  parseISO(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })

export function formatRange(start: string, end: string): string {
  const a = parseISO(start)
  const b = parseISO(end)
  const md = (d: Date) => d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
  return a.getFullYear() === b.getFullYear()
    ? `${md(a)} – ${md(b)}, ${b.getFullYear()}`
    : `${md(a)}, ${a.getFullYear()} – ${md(b)}, ${b.getFullYear()}`
}
