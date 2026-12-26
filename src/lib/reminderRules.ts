// Which reminders are due. Pure (no storage, no browser APIs), so the browser and the push sender
// on the server decide the same way.
import type { DailyTarget, Expense, WeeklyTarget } from '../types'
import { weekStartOf } from './dates'

export interface Slot {
  on: boolean
  time: string
}
export interface ReminderSettings {
  morning: Slot
  evening: Slot
  weekly: Slot
  expenses: Slot
}

export const DEFAULT_SETTINGS: ReminderSettings = {
  morning: { on: false, time: '08:00' },
  evening: { on: false, time: '20:00' },
  weekly: { on: false, time: '18:00' },
  expenses: { on: false, time: '21:00' },
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** Fills in anything missing or malformed with the defaults. */
export function normalizeSettings(x: unknown): ReminderSettings {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, Partial<Slot> | undefined>
  const slot = (k: keyof ReminderSettings): Slot => ({
    on: o[k]?.on === true,
    time: typeof o[k]?.time === 'string' && TIME.test(o[k]!.time!) ? o[k]!.time! : DEFAULT_SETTINGS[k].time,
  })
  return { morning: slot('morning'), evening: slot('evening'), weekly: slot('weekly'), expenses: slot('expenses') }
}

/** A reminder that is more than this late is skipped (the target just shows as overdue instead). */
export const WINDOW_MIN = 180

export interface Due {
  id: string
  title: string
  body: string
  url: string
}

/** The local calendar day, minutes since midnight, and weekday (0 = Sunday) of "now". */
export interface LocalTime {
  day: string
  minutes: number
  dow: number
}

export interface Data {
  daily: Pick<DailyTarget, '_id' | 'title' | 'date' | 'status' | 'remindAt'>[]
  weekly: Pick<WeeklyTarget, 'weekStartDate' | 'status'>[]
  expenses: Pick<Expense, 'date'>[]
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
const inWindow = (t: string, nowMin: number) => nowMin >= minutes(t) && nowMin - minutes(t) <= WINDOW_MIN
const short = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Everything that should have fired by `at` (callers skip the ones already fired). */
export function computeDue(s: ReminderSettings, db: Data, at: LocalTime): Due[] {
  const { day, minutes: nowMin } = at
  const out: Due[] = []

  const open = db.daily.filter((t) => t.date === day && t.status !== 'completed')
  for (const t of open) {
    if (t.remindAt && inWindow(t.remindAt, nowMin)) {
      out.push({ id: `t:${t._id}:${t.remindAt}`, title: short(t.title), body: `Reminder for ${t.remindAt}`, url: '/daily/' })
    }
  }

  if (s.morning.on && inWindow(s.morning.time, nowMin)) {
    out.push({
      id: `morning:${day}`,
      title: 'Good morning',
      body: open.length ? `${plural(open.length, 'target')} for today: ${short(open[0].title)}${open.length > 1 ? '…' : ''}` : 'Nothing planned yet. Add today’s targets.',
      url: '/daily/',
    })
  }

  if (s.evening.on && open.length && inWindow(s.evening.time, nowMin)) {
    out.push({ id: `evening:${day}`, title: 'Evening check-in', body: `${plural(open.length, 'target')} still open today.`, url: '/daily/' })
  }

  if (s.expenses.on && inWindow(s.expenses.time, nowMin) && !db.expenses.some((e) => e.date === day)) {
    out.push({ id: `expenses:${day}`, title: 'Log your expenses', body: 'Nothing logged today. Add what you spent.', url: '/expenses/' })
  }

  if (s.weekly.on && at.dow === 0 && inWindow(s.weekly.time, nowMin)) {
    const week = db.weekly.filter((t) => t.weekStartDate === weekStartOf(day))
    const done = week.filter((t) => t.status === 'completed').length
    out.push({
      id: `weekly:${day}`,
      title: 'Weekly review',
      body: week.length ? `${done} of ${week.length} weekly targets done. Time to review the week.` : 'Plan your targets for next week.',
      url: '/review/',
    })
  }
  return out
}
