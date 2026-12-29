// The personal side of the app: an inbox, dates and bills, and habits. None of it has its own storage.
//  - an inbox item is a daily target tagged `inbox` that carries over until it is dealt with,
//  - a date or bill is a yearly or monthly rule tagged `date`,
//  - a habit is a daily or weekday rule tagged `habit`, checked off by finishing the target it creates.
// So all of it syncs, backs up and gets reminders through what already exists. Pure helpers only.
import type { DailyTarget, Rule } from '@/types'
import { addDays } from './dates'
import { occursOn } from './recurrence'

/** The expense rule that logs a bill's payment on its due day. */
export const payRuleId = (billRuleId: string) => `${billRuleId}-pay`

export const INBOX_TAG = 'inbox'
export const DATE_TAG = 'date'
export const HABIT_TAG = 'habit'

export const DATE_KINDS = [
  { id: 'birthday', label: 'Birthday', emoji: '🎂' },
  { id: 'anniversary', label: 'Anniversary', emoji: '💍' },
  { id: 'bill', label: 'Bill or renewal', emoji: '💳' },
  { id: 'other', label: 'Other', emoji: '📌' },
] as const
export type DateKind = (typeof DATE_KINDS)[number]['id']

export const kindOf = (r: Pick<Rule, 'tags'>): (typeof DATE_KINDS)[number] =>
  DATE_KINDS.find((k) => r.tags?.includes(k.id)) ?? DATE_KINDS[DATE_KINDS.length - 1]

const isTargetRule = (r: Rule) => r.what === 'target'
export const isDateRule = (r: Rule) => isTargetRule(r) && !!r.tags?.includes(DATE_TAG)
export const isBillRule = (r: Rule) => isDateRule(r) && !!r.tags?.includes('bill')

/** The id of the expense logged when a bill's target is marked paid (one per target, so it is never logged twice). */
export const paidExpenseId = (targetId: string) => `paid:${targetId}`

export type BillState =
  | { state: 'paid'; on: string }
  | { state: 'due'; target: DailyTarget }
  | { state: 'overdue'; target: DailyTarget; daysLate: number }
  | { state: 'upcoming' }

/** Whether a bill's latest occurrence is paid: finishing its target is paying it. */
export function billState(rule: Rule, daily: DailyTarget[], today: string): BillState {
  const mine = daily.filter((t) => t.ruleId === rule._id)
  const open = mine.filter((t) => t.status !== 'completed' && t.date <= today).sort((a, b) => a.date.localeCompare(b.date))[0]
  if (open) {
    const late = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${open.date}T12:00:00Z`)) / 86_400_000)
    return late > 0 ? { state: 'overdue', target: open, daysLate: late } : { state: 'due', target: open }
  }
  const paid = mine.filter((t) => t.status === 'completed').sort((a, b) => b.date.localeCompare(a.date))[0]
  return paid ? { state: 'paid', on: paid.date } : { state: 'upcoming' }
}

export const isHabitRule = (r: Rule) => isTargetRule(r) && !!r.tags?.includes(HABIT_TAG)

/** Open inbox items, newest first. */
export const inboxItems = (daily: DailyTarget[]) =>
  daily.filter((t) => t.tags?.includes(INBOX_TAG) && t.status !== 'completed').sort((a, b) => b.createdAt.localeCompare(a.createdAt))

export interface Upcoming {
  rule: Rule
  date: string
  inDays: number
}

/** Dates and bills falling in the next `days` days (today included), soonest first. */
export function upcomingDates(rules: Rule[], from: string, days: number): Upcoming[] {
  const out: Upcoming[] = []
  for (const rule of rules.filter(isDateRule)) {
    for (let i = 0; i <= days; i++) {
      const date = addDays(from, i)
      if (occursOn(rule, date)) {
        out.push({ rule, date, inDays: i })
        break
      }
    }
  }
  return out.sort((a, b) => a.inDays - b.inDays || a.rule.title.localeCompare(b.rule.title))
}

export type DayState = 'done' | 'missed' | 'pending' | 'off'
export interface HabitStats {
  streak: number
  best: number
  /** Oldest first, ending today. */
  last7: DayState[]
  /** null when the habit is not scheduled today. */
  doneToday: boolean | null
}

/** A year at most, which is plenty for a streak and bounds the loop. */
const WINDOW = 365

/**
 * A scheduled day counts when its target was finished. A day with no target (the app was not opened,
 * or the rule had not started) counts as missed once it is over. Today never breaks a streak: it can still be done.
 */
export function habitStats(rule: Rule, daily: Pick<DailyTarget, 'ruleId' | 'date' | 'status'>[], today: string): HabitStats {
  const done = new Set(daily.filter((t) => t.ruleId === rule._id && t.status === 'completed').map((t) => t.date))
  const stateOf = (d: string): DayState => {
    if (!occursOn(rule, d)) return 'off'
    if (done.has(d)) return 'done'
    return d === today ? 'pending' : 'missed'
  }
  let run = 0
  let best = 0
  const first = rule.startDate > addDays(today, -WINDOW) ? rule.startDate : addDays(today, -WINDOW)
  for (let d = first; d <= today; d = addDays(d, 1)) {
    const s = stateOf(d)
    if (s === 'done') best = Math.max(best, ++run)
    else if (s === 'missed') run = 0
  }
  const state = stateOf(today)
  return {
    streak: run,
    best,
    last7: Array.from({ length: 7 }, (_, i) => stateOf(addDays(today, i - 6))),
    doneToday: state === 'off' ? null : state === 'done',
  }
}
