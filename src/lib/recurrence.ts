// Pure helpers for recurring rules. No storage access, so the browser and the server share them.
import type { DailyTarget, Expense, Repeat, Rule } from '../types'
import { addDays, parseISO } from './dates'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Longest span materialised in one call, so a bad date can never loop for long. */
const MAX_DAYS = 400

export const weekdayName = (d: number) => WEEKDAYS[d] ?? ''

export function occursOn(rule: Pick<Rule, 'repeat' | 'startDate' | 'endDate'>, date: string): boolean {
  if (date < rule.startDate || (rule.endDate && date > rule.endDate)) return false
  const d = parseISO(date)
  const { freq, day } = rule.repeat
  switch (freq) {
    case 'daily':
      return true
    case 'weekdays':
      return d.getDay() >= 1 && d.getDay() <= 5
    case 'weekly':
      return d.getDay() === day
    case 'monthly': {
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
      return d.getDate() === Math.min(day ?? 1, last)
    }
  }
}

export function describeRepeat(r: Repeat): string {
  if (r.freq === 'weekly') return `Every ${weekdayName(r.day ?? 0)}`
  if (r.freq === 'monthly') return `Monthly on day ${r.day}`
  return r.freq === 'daily' ? 'Every day' : 'Every weekday'
}

/** The repeat that matches "this date": used by the "repeat" choice when adding something on a day. */
export function repeatFor(freq: Repeat['freq'], date: string): Repeat {
  const d = parseISO(date)
  if (freq === 'weekly') return { freq, day: d.getDay() }
  if (freq === 'monthly') return { freq, day: d.getDate() }
  return { freq }
}

export const instanceId = (ruleId: string, date: string) => `${ruleId}:${date}`

/**
 * A fixed moment before anything the user can do on that day. Every device creates the exact same
 * record, so two devices that both generate it never overwrite each other's edits.
 */
const baseline = (date: string) => `${date}T00:00:00.000Z`

/** The items a rule produces from..to, skipping ids for which `skip` returns true (existing or deleted). */
export function instances(
  rule: Rule,
  from: string,
  to: string,
  skip: (kind: 'daily' | 'expenses', id: string) => boolean,
): (DailyTarget | Expense)[] {
  const out: (DailyTarget | Expense)[] = []
  let date = from < rule.startDate ? rule.startDate : from
  const last = rule.endDate && rule.endDate < to ? rule.endDate : to
  for (let n = 0; date <= last && n < MAX_DAYS; n++, date = addDays(date, 1)) {
    if (!occursOn(rule, date)) continue
    const _id = instanceId(rule._id, date)
    const at = baseline(date)
    if (rule.what === 'target') {
      if (skip('daily', _id)) continue
      out.push({
        _id,
        title: rule.title,
        description: rule.description,
        status: 'not_started',
        date,
        ruleId: rule._id,
        ...(rule.tags && { tags: rule.tags }),
        ...(rule.remindAt && { remindAt: rule.remindAt }),
        ...(rule.durationMin && { durationMin: rule.durationMin }),
        createdAt: at,
        updatedAt: at,
      })
    } else {
      if (skip('expenses', _id)) continue
      out.push({ _id, amount: rule.amount ?? 0, category: rule.category ?? 'other', note: rule.title, date, ruleId: rule._id, createdAt: at, updatedAt: at })
    }
  }
  return out
}
