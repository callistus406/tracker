// Realistic made-up data for testing charts, streaks, insights and badges. Deterministic: the same
// call always gives the same data, so a problem can be reproduced. Every id starts with "seed-"
// (marks excepted: their ids are fixed as `type:date`, so they are tracked separately).
import type { Category, DailyTarget, Expense, Mark, Rule, Status, Template, WeeklyTarget } from '../types'
import { addDays, parseISO, weekStartOf } from './dates'

export const SEED_PREFIX = 'seed-'

export interface SeedData {
  daily: DailyTarget[]
  weekly: WeeklyTarget[]
  expenses: Expense[]
  rules: Rule[]
  templates: Template[]
  marks: Mark[]
}

/** Small seeded random generator (mulberry32). */
function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const POOL: [title: string, tag: string][] = [
  ['Morning run', 'health'], ['Read 20 pages', 'learning'], ['Inbox zero', 'work'], ['Plan the day', 'work'],
  ['Call family', 'people'], ['Meal prep', 'home'], ['Stretch 10 minutes', 'health'], ['Write in journal', 'mind'],
  ['Review budget', 'money'], ['Deep work block', 'work'], ['Tidy desk', 'home'], ['Practice guitar', 'learning'],
  ['Water the plants', 'home'], ['Pay bills', 'money'], ['Study session', 'learning'],
]
const STEPS = ['Gather what is needed', 'Do the main part', 'Check the result', 'Tidy up']
const WEEKLY = ['Finish the report', 'Three workouts', 'Plan next week’s meals', 'Clean the kitchen', 'Read one chapter']

// Tuesdays go well and Fridays do not, so the weekday insight has something to find.
const BY_WEEKDAY = [0.6, 0.75, 0.92, 0.8, 0.78, 0.5, 0.62]

const SPEND: { category: Category; weight: number; min: number; max: number }[] = [
  { category: 'food', weight: 5, min: 4, max: 22 },
  { category: 'transport', weight: 3, min: 2, max: 15 },
  { category: 'shopping', weight: 1.5, min: 10, max: 80 },
  { category: 'fun', weight: 1.5, min: 8, max: 45 },
  { category: 'health', weight: 0.7, min: 8, max: 40 },
  { category: 'other', weight: 0.8, min: 3, max: 25 },
]
const NOTES: Record<string, string[]> = {
  food: ['Lunch', 'Groceries', 'Coffee', 'Dinner out'],
  transport: ['Bus', 'Fuel', 'Taxi'],
  shopping: ['Clothes', 'Household'],
  fun: ['Cinema', 'Games', 'Drinks'],
  health: ['Pharmacy', 'Gym'],
  other: ['Gift', 'Misc'],
}

const round2 = (n: number) => Math.round(n * 100) / 100
/** A local time on a date, as the ISO string the app stores. */
function at(date: string, hour: number, minute = 0) {
  const d = parseISO(date)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

export function makeSeed(today: string, days = 90): SeedData {
  const rand = rng(20260101)
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)]
  const out: SeedData = { daily: [], weekly: [], expenses: [], rules: [], templates: [], marks: [] }
  const first = addDays(today, -days)
  const restWeeks = new Set<string>()

  for (let n = 0; n < days; n++) {
    const date = addDays(first, n)
    const dow = parseISO(date).getDay()
    const count = 2 + Math.floor(rand() * 4)
    const titles = [...POOL].sort(() => rand() - 0.5).slice(0, count)
    let done = 0

    titles.forEach(([title, tag], i) => {
      const hasList = rand() < 0.25
      const p = Math.min(0.98, BY_WEEKDAY[dow] + (hasList ? 0.1 : 0))
      const status: Status = rand() < p ? 'completed' : rand() < 0.3 ? 'in_progress' : 'not_started'
      if (status === 'completed') done++
      const steps = hasList ? STEPS.slice(0, 2 + Math.floor(rand() * 3)) : []
      const finishedAt = status === 'completed' ? at(date, rand() < 0.3 ? 6 + Math.floor(rand() * 3) : 9 + Math.floor(rand() * 12), Math.floor(rand() * 60)) : at(date, 7, 30)
      const target: DailyTarget = {
        _id: `${SEED_PREFIX}d-${n}-${i}`,
        title,
        description: '',
        status,
        date,
        tags: [tag],
        createdAt: at(date, 7, 30),
        updatedAt: finishedAt,
      }
      if (steps.length) {
        const doneSteps = status === 'completed' ? steps.length : status === 'in_progress' ? 1 : 0
        target.subtasks = steps.map((s, k) => ({ id: `${SEED_PREFIX}s-${n}-${i}-${k}`, title: s, done: k < doneSteps }))
      }
      if (status === 'completed' && rand() < 0.15) target.focusMin = rand() < 0.5 ? 25 : 50
      if (rand() < 0.2) target.remindAt = `${String(8 + Math.floor(rand() * 10)).padStart(2, '0')}:00`
      out.daily.push(target)
    })

    // Moods follow how the day went, with some days left blank.
    if (rand() < 0.7) {
      const rate = done / count
      const value = rate >= 0.8 ? 4 + Math.floor(rand() * 2) : rate <= 0.5 ? 1 + Math.floor(rand() * 2) : 3
      out.marks.push({ _id: `mood:${date}`, type: 'mood', key: date, value, createdAt: at(date, 21), updatedAt: at(date, 21) })
    }

    // One rest day in some weeks, on a day that was not fully finished.
    const week = weekStartOf(date)
    if (!restWeeks.has(week) && done < count && rand() < 0.3 && date < today) {
      restWeeks.add(week)
      out.marks.push({ _id: `rest:${date}`, type: 'rest', key: date, createdAt: at(date, 22), updatedAt: at(date, 22) })
    }

    // Spending: a few small items most days, and rent on the 1st.
    const items = Math.floor(rand() * 4)
    for (let k = 0; k < items; k++) {
      let r = rand() * SPEND.reduce((s, x) => s + x.weight, 0)
      const kind = SPEND.find((x) => (r -= x.weight) < 0) ?? SPEND[0]
      out.expenses.push({
        _id: `${SEED_PREFIX}e-${n}-${k}`,
        amount: round2(kind.min + rand() * (kind.max - kind.min)),
        category: kind.category,
        note: pick(NOTES[kind.category]),
        date,
        createdAt: at(date, 12 + k),
        updatedAt: at(date, 12 + k),
      })
    }
    if (date.endsWith('-01')) {
      out.expenses.push({ _id: `${SEED_PREFIX}e-${n}-rent`, amount: 650, category: 'bills', note: 'Rent', date, createdAt: at(date, 9), updatedAt: at(date, 9) })
    }

    // Weekly targets, created on each Monday.
    if (dow === 1) {
      WEEKLY.slice(0, 3).forEach((title, i) => {
        out.weekly.push({
          _id: `${SEED_PREFIX}w-${n}-${i}`,
          title,
          description: '',
          status: rand() < 0.7 ? 'completed' : 'not_started',
          weekStartDate: date,
          weekEndDate: addDays(date, 6),
          createdAt: at(date, 8),
          updatedAt: at(addDays(date, 4), 18),
        })
      })
    }
  }

  const stamp = at(first, 8)
  out.rules.push(
    { _id: `${SEED_PREFIX}rule-stretch`, what: 'target', title: 'Stretch 10 minutes', description: '', tags: ['health'], repeat: { freq: 'weekdays' }, startDate: first, createdAt: stamp, updatedAt: stamp },
    { _id: `${SEED_PREFIX}rule-phone`, what: 'expense', title: 'Phone plan', description: '', amount: 25, category: 'bills', repeat: { freq: 'monthly', day: 5 }, startDate: first, createdAt: stamp, updatedAt: stamp },
  )
  out.templates.push({
    _id: `${SEED_PREFIX}tpl-weekday`,
    name: 'Typical weekday',
    items: [{ title: 'Plan the day', description: '', tags: ['work'] }, { title: 'Deep work block', description: '', tags: ['work'] }, { title: 'Review budget', description: '' }],
    createdAt: stamp,
    updatedAt: stamp,
  })
  return out
}
