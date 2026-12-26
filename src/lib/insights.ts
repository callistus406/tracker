// Plain-statistics insights, "on this day", the year in review and the daily focus pick.
// Pure: they only look at the data they are given.
import type { DailyTarget, Expense, Mark, WeeklyTarget } from '../types'
import { CATEGORY_LABEL } from '../types'
import { addDays, parseISO } from './dates'
import { dayMap, restDays, streaks, type GameData } from './game'

const WEEKDAY = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']
const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0)

/** Needs enough data before saying anything, so it never states a pattern from two days. */
export function insights(data: GameData, today: string, fmt: (n: number) => string): string[] {
  const out: string[] = []
  const past = data.daily.filter((t) => t.date <= today)

  // Best and worst weekday, from days that had at least 2 targets.
  const byDow = new Map<number, { days: number; done: number; total: number }>()
  for (const [date, d] of dayMap(past)) {
    if (d.total < 2 || date === today) continue
    const dow = parseISO(date).getDay()
    const e = byDow.get(dow) ?? { days: 0, done: 0, total: 0 }
    e.days++
    e.done += d.done
    e.total += d.total
    byDow.set(dow, e)
  }
  const dows = [...byDow].filter(([, e]) => e.days >= 3).map(([dow, e]) => ({ dow, rate: pct(e.done, e.total) }))
  if (dows.length >= 4) {
    dows.sort((a, b) => b.rate - a.rate)
    const best = dows[0]
    const worst = dows[dows.length - 1]
    if (best.rate - worst.rate >= 15) out.push(`You finish the most on ${WEEKDAY[best.dow]} (${best.rate}%) and the least on ${WEEKDAY[worst.dow]} (${worst.rate}%).`)
  }

  // Checklists.
  const closed = past.filter((t) => t.date < today)
  const withList = closed.filter((t) => t.subtasks?.length)
  const without = closed.filter((t) => !t.subtasks?.length)
  if (withList.length >= 5 && without.length >= 5) {
    const a = pct(withList.filter((t) => t.status === 'completed').length, withList.length)
    const b = pct(without.filter((t) => t.status === 'completed').length, without.length)
    if (a - b >= 10) out.push(`Targets with a checklist get finished ${a}% of the time, against ${b}% without one.`)
  }

  // Tags.
  const tags = new Map<string, { done: number; total: number }>()
  for (const t of closed) for (const tag of t.tags ?? []) {
    const e = tags.get(tag) ?? { done: 0, total: 0 }
    e.total++
    if (t.status === 'completed') e.done++
    tags.set(tag, e)
  }
  const tagRates = [...tags].filter(([, e]) => e.total >= 5).map(([tag, e]) => ({ tag, rate: pct(e.done, e.total) })).sort((a, b) => b.rate - a.rate)
  if (tagRates.length >= 2 && tagRates[0].rate - tagRates[tagRates.length - 1].rate >= 20) {
    out.push(`#${tagRates[0].tag} targets get done the most (${tagRates[0].rate}%); #${tagRates[tagRates.length - 1].tag} the least (${tagRates[tagRates.length - 1].rate}%).`)
  }

  // Mood against completion.
  const moods = new Map(data.marks.filter((m) => m.type === 'mood').map((m) => [m.key, m.value ?? 0]))
  const days = dayMap(past)
  const good = { done: 0, total: 0, n: 0 }
  const rough = { done: 0, total: 0, n: 0 }
  for (const [date, v] of moods) {
    const d = days.get(date)
    if (!d || d.total === 0 || date === today) continue
    const g = v >= 4 ? good : v <= 2 ? rough : null
    if (g) {
      g.done += d.done
      g.total += d.total
      g.n++
    }
  }
  if (good.n >= 3 && rough.n >= 3) {
    out.push(`On good days you finish ${pct(good.done, good.total)}% of your targets; on rough days ${pct(rough.done, rough.total)}%.`)
  }

  // Spending this month.
  const month = today.slice(0, 7)
  const spend = new Map<string, number>()
  for (const e of data.expenses as Expense[]) if (e.date.startsWith(month)) spend.set(e.category, (spend.get(e.category) ?? 0) + e.amount)
  const top = [...spend].sort((a, b) => b[1] - a[1])[0]
  const total = [...spend.values()].reduce((n, v) => n + v, 0)
  if (top && spend.size >= 2 && total > 0 && top[1] / total >= 0.3) out.push(`${CATEGORY_LABEL[top[0] as Expense['category']]} is ${Math.round((top[1] / total) * 100)}% of this month’s spending (${fmt(top[1])}).`)

  // Focus time over the last 7 days.
  const since = addDays(today, -6)
  const focus = data.daily.filter((t) => t.date >= since && t.date <= today).reduce((n, t) => n + (t.focusMin ?? 0), 0)
  if (focus >= 30) out.push(`You focused for ${Math.floor(focus / 60) ? `${Math.floor(focus / 60)}h ` : ''}${focus % 60}m in the last 7 days.`)

  return out
}

// ---- On this day ----

export interface Memory {
  label: string
  date: string
  total: number
  done: number
  titles: string[]
  spent: number
}

const sameDayBack = (today: string, months: number) => {
  const d = parseISO(today)
  const target = new Date(d.getFullYear(), d.getMonth() - months, 1)
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(d.getDate(), last))
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`
}

/** What happened on this date a month and a year ago, if anything. */
export function onThisDay(data: Pick<GameData, 'daily' | 'expenses'>, today: string): Memory[] {
  return ([['A month ago', 1], ['A year ago', 12]] as const)
    .map(([label, months]) => {
      const date = sameDayBack(today, months)
      const day = data.daily.filter((t) => t.date === date)
      return {
        label,
        date,
        total: day.length,
        done: day.filter((t) => t.status === 'completed').length,
        titles: day.filter((t) => t.status === 'completed').slice(0, 3).map((t) => t.title),
        spent: Math.round(data.expenses.filter((e) => e.date === date).reduce((n, e) => n + e.amount, 0) * 100) / 100,
      }
    })
    .filter((m) => m.total > 0 || m.spent > 0)
}

// ---- Daily focus pick ----

/** Up to `n` open targets for today, most pressing first: due reminders, started, carried over. */
export function pickFocus(daily: DailyTarget[], today: string, nowHM: string, n = 3): DailyTarget[] {
  const score = (t: DailyTarget) =>
    (t.remindAt ? (t.remindAt <= nowHM ? 4 : 2) : 0) + (t.status === 'in_progress' ? 3 : 0) + (t.movedFrom ? 2 : 0) + (t.subtasks?.length ? 1 : 0)
  return daily
    .filter((t) => t.date === today && t.status !== 'completed')
    .sort((a, b) => score(b) - score(a) || a.createdAt.localeCompare(b.createdAt))
    .slice(0, n)
}

// ---- Year in review ----

export interface YearReview {
  year: number
  doneTargets: number
  totalTargets: number
  doneWeekly: number
  bestStreak: number
  busiestWeekday: string | null
  bestMonth: { month: number; done: number } | null
  topTag: { tag: string; done: number } | null
  spent: number
  topCategory: { label: string; amount: number } | null
  focusMin: number
  moodAverage: number | null
  daysTracked: number
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = (i: number) => MONTHS[i - 1]

export function yearReview(data: GameData, year: number, today: string): YearReview {
  const y = String(year)
  const daily = data.daily.filter((t) => t.date.startsWith(y))
  const weekly = data.weekly.filter((t) => t.weekStartDate.startsWith(y))
  const done = daily.filter((t) => t.status === 'completed')

  const byDow = new Array(7).fill(0)
  const byMonth = new Array(13).fill(0)
  const tags = new Map<string, number>()
  for (const t of done) {
    byDow[parseISO(t.date).getDay()]++
    byMonth[Number(t.date.slice(5, 7))]++
    for (const tag of t.tags ?? []) tags.set(tag, (tags.get(tag) ?? 0) + 1)
  }
  const bestDow = byDow.indexOf(Math.max(...byDow))
  const bestMonthIdx = byMonth.indexOf(Math.max(...byMonth))
  const topTag = [...tags].sort((a, b) => b[1] - a[1])[0]

  const expenses = data.expenses.filter((e) => e.date.startsWith(y)) as Expense[]
  const cat = new Map<string, number>()
  for (const e of expenses) cat.set(e.category, (cat.get(e.category) ?? 0) + e.amount)
  const topCat = [...cat].sort((a, b) => b[1] - a[1])[0]

  const moods = data.marks.filter((m: Mark) => m.type === 'mood' && m.key.startsWith(y))
  const upTo = year === Number(today.slice(0, 4)) ? today : `${y}-12-31`
  const yearDays = dayMap(daily)

  return {
    year,
    doneTargets: done.length,
    totalTargets: daily.length,
    doneWeekly: weekly.filter((t: WeeklyTarget) => t.status === 'completed').length,
    // Only this year's days, so a streak that began last December starts counting on 1 January.
    bestStreak: streaks(yearDays, restDays(data.marks.filter((m) => m.key.startsWith(y))), upTo).best,
    busiestWeekday: done.length ? WEEKDAY[bestDow] : null,
    bestMonth: done.length ? { month: bestMonthIdx, done: byMonth[bestMonthIdx] } : null,
    topTag: topTag ? { tag: topTag[0], done: topTag[1] } : null,
    spent: Math.round(expenses.reduce((n, e) => n + e.amount, 0) * 100) / 100,
    topCategory: topCat ? { label: CATEGORY_LABEL[topCat[0] as Expense['category']], amount: Math.round(topCat[1] * 100) / 100 } : null,
    focusMin: daily.reduce((n, t) => n + (t.focusMin ?? 0), 0) + weekly.reduce((n, t) => n + (t.focusMin ?? 0), 0),
    moodAverage: moods.length ? Math.round((moods.reduce((n, m) => n + (m.value ?? 0), 0) / moods.length) * 10) / 10 : null,
    daysTracked: yearDays.size,
  }
}
