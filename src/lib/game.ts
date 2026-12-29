// XP, levels, badges and streaks. Everything is worked out from the synced data, so every device
// shows the same numbers. Pure: no storage, no browser APIs.
import type { DailyTarget, Expense, Mark, WeeklyTarget } from '../types'
import { addDays, SOMEDAY } from './dates'

export interface GameData {
  daily: DailyTarget[]
  weekly: WeeklyTarget[]
  expenses: Pick<Expense, 'date' | 'amount'>[]
  marks: Mark[]
}

// ---- Days and streaks ----

export interface DayInfo {
  total: number
  done: number
}
const isFull = (d?: DayInfo) => !!d && d.total > 0 && d.done === d.total

export function dayMap(daily: Pick<DailyTarget, 'date' | 'status'>[]): Map<string, DayInfo> {
  const days = new Map<string, DayInfo>()
  for (const t of daily) {
    if (t.date === SOMEDAY) continue
    const d = days.get(t.date) ?? { total: 0, done: 0 }
    d.total++
    if (t.status === 'completed') d.done++
    days.set(t.date, d)
  }
  return days
}

export const restDays = (marks: Pick<Mark, 'type' | 'key'>[]) => new Set(marks.filter((m) => m.type === 'rest').map((m) => m.key))

const MAX_WALK = 5000

/**
 * Consecutive days with every target completed. A rest day neither adds to the streak nor breaks it,
 * and so does today while it is still in progress.
 */
export function streaks(days: Map<string, DayInfo>, rests: Set<string>, today: string): { current: number; best: number } {
  let current = 0
  let d = today
  if (!isFull(days.get(d)) && !rests.has(d)) d = addDays(d, -1)
  for (let n = 0; n < MAX_WALK; n++, d = addDays(d, -1)) {
    if (isFull(days.get(d))) current++
    else if (!rests.has(d)) break
  }

  const full = [...days].filter(([, v]) => isFull(v)).map(([k]) => k).sort()
  let best = 0
  let run = 0
  if (full.length) {
    d = full[0]
    for (let n = 0; d <= today && n < MAX_WALK; n++, d = addDays(d, 1)) {
      if (isFull(days.get(d))) best = Math.max(best, ++run)
      else if (!rests.has(d)) run = 0
    }
  }
  return { current, best }
}

// ---- Stats the rules below read ----

export interface Stats {
  doneTargets: number
  doneWeekly: number
  steps: number
  focusMin: number
  currentStreak: number
  bestStreak: number
  /** Days with at least 3 targets, all completed. */
  perfectDays: number
  /** Weeks with at least 3 weekly targets, all completed. */
  perfectWeeks: number
  /** Targets finished before 9am (judged by when they were last saved). */
  earlyBirds: number
  /** Completed targets that a recurring rule created. */
  habitsDone: number
  /** Longest run of consecutive days with an expense logged. */
  loggingStreak: number
  /** Longest run of past months that stayed within the monthly budget. */
  underBudgetMonths: number
  moods: number
  restDays: number
}

function longestRun(sortedKeys: string[], next: (k: string) => string): number {
  let best = 0
  let run = 0
  let prev = ''
  for (const k of sortedKeys) {
    run = prev && next(prev) === k ? run + 1 : 1
    prev = k
    best = Math.max(best, run)
  }
  return best
}

const nextMonth = (m: string) => {
  const [y, mo] = m.split('-').map(Number)
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
}

export function computeStats(data: GameData, today: string, budget: number): Stats {
  const targets = [...data.daily, ...data.weekly]
  const doneDaily = data.daily.filter((t) => t.status === 'completed')
  const doneWeekly = data.weekly.filter((t) => t.status === 'completed')
  const days = dayMap(data.daily)
  const rests = restDays(data.marks)
  const s = streaks(days, rests, today)

  const weeks = new Map<string, DayInfo>()
  for (const t of data.weekly) {
    const w = weeks.get(t.weekStartDate) ?? { total: 0, done: 0 }
    w.total++
    if (t.status === 'completed') w.done++
    weeks.set(t.weekStartDate, w)
  }

  const early = doneDaily.filter((t) => {
    const at = new Date(t.updatedAt)
    return at.getHours() < 9 && at.getFullYear() * 10000 + (at.getMonth() + 1) * 100 + at.getDate() === Number(t.date.replaceAll('-', ''))
  })

  const loggedDays = [...new Set(data.expenses.map((e) => e.date))].sort()
  const months = new Map<string, number>()
  for (const e of data.expenses) months.set(e.date.slice(0, 7), (months.get(e.date.slice(0, 7)) ?? 0) + e.amount)
  const thisMonth = today.slice(0, 7)
  const under = budget > 0 ? [...months].filter(([m, total]) => m < thisMonth && total <= budget + 1e-9).map(([m]) => m).sort() : []

  return {
    doneTargets: doneDaily.length,
    doneWeekly: doneWeekly.length,
    steps: targets.reduce((n, t) => n + (t.subtasks?.filter((x) => x.done).length ?? 0), 0),
    focusMin: targets.reduce((n, t) => n + (t.focusMin ?? 0), 0),
    currentStreak: s.current,
    bestStreak: s.best,
    perfectDays: [...days.values()].filter((d) => d.total >= 3 && d.done === d.total).length,
    perfectWeeks: [...weeks.values()].filter((w) => w.total >= 3 && w.done === w.total).length,
    earlyBirds: early.length,
    habitsDone: doneDaily.filter((t) => t.ruleId).length,
    loggingStreak: longestRun(loggedDays, (d) => addDays(d, 1)),
    underBudgetMonths: longestRun(under, nextMonth),
    moods: data.marks.filter((m) => m.type === 'mood').length,
    restDays: rests.size,
  }
}

// ---- XP and levels ----

export const XP = { target: 10, weekly: 25, step: 2, fullDay: 20, fullWeek: 50, loggedDay: 3, mood: 2, perFiveFocusMin: 1 } as const

export interface XpBreakdown {
  targets: number
  steps: number
  focus: number
  bonuses: number
  logging: number
  moods: number
  total: number
}

export function computeXp(data: GameData): XpBreakdown {
  const days = dayMap(data.daily)
  const weeks = new Map<string, DayInfo>()
  for (const t of data.weekly) {
    const w = weeks.get(t.weekStartDate) ?? { total: 0, done: 0 }
    w.total++
    if (t.status === 'completed') w.done++
    weeks.set(t.weekStartDate, w)
  }
  const all = [...data.daily, ...data.weekly]
  const targets =
    data.daily.filter((t) => t.status === 'completed').length * XP.target + data.weekly.filter((t) => t.status === 'completed').length * XP.weekly
  const steps = all.reduce((n, t) => n + (t.subtasks?.filter((x) => x.done).length ?? 0), 0) * XP.step
  const focus = Math.floor(all.reduce((n, t) => n + (t.focusMin ?? 0), 0) / 5) * XP.perFiveFocusMin
  const bonuses =
    [...days.values()].filter((d) => d.total >= 2 && d.done === d.total).length * XP.fullDay +
    [...weeks.values()].filter((w) => w.total >= 1 && w.done === w.total).length * XP.fullWeek
  const logging = new Set(data.expenses.map((e) => e.date)).size * XP.loggedDay
  const moods = data.marks.filter((m) => m.type === 'mood').length * XP.mood
  return { targets, steps, focus, bonuses, logging, moods, total: targets + steps + focus + bonuses + logging + moods }
}

/** XP needed to reach level n: 0, 100, 300, 600, 1000, … */
export const levelStart = (n: number) => 50 * n * (n - 1)
export const levelFor = (xp: number) => Math.max(1, Math.floor((1 + Math.sqrt(1 + (4 * xp) / 50)) / 2))

const TITLES = ['Beginner', 'Planner', 'Doer', 'Finisher', 'Streaker', 'Achiever', 'Master', 'Legend']
export const levelTitle = (level: number) => TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 2))]

export interface Level {
  level: number
  title: string
  xp: number
  /** XP earned inside this level and the size of this level, for a progress bar. */
  into: number
  span: number
}

export function levelInfo(xp: number): Level {
  const level = levelFor(xp)
  const start = levelStart(level)
  return { level, title: levelTitle(level), xp, into: xp - start, span: levelStart(level + 1) - start }
}

// ---- Achievements ----

export interface AchievementDef {
  id: string
  name: string
  emoji: string
  hint: string
  goal: number
  value: (s: Stats) => number
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first', name: 'First step', emoji: '🌱', hint: 'Complete a target', goal: 1, value: (s) => s.doneTargets },
  { id: 'ten', name: 'Getting going', emoji: '✅', hint: 'Complete 10 targets', goal: 10, value: (s) => s.doneTargets },
  { id: 'hundred', name: 'Centurion', emoji: '💯', hint: 'Complete 100 targets', goal: 100, value: (s) => s.doneTargets },
  { id: 'five-hundred', name: 'Unstoppable', emoji: '🚀', hint: 'Complete 500 targets', goal: 500, value: (s) => s.doneTargets },
  { id: 'streak-3', name: 'On a roll', emoji: '🔥', hint: 'A 3-day streak', goal: 3, value: (s) => s.bestStreak },
  { id: 'streak-7', name: 'Full week', emoji: '📅', hint: 'A 7-day streak', goal: 7, value: (s) => s.bestStreak },
  { id: 'streak-30', name: 'Habit formed', emoji: '🏆', hint: 'A 30-day streak', goal: 30, value: (s) => s.bestStreak },
  { id: 'perfect-day', name: 'Clean sweep', emoji: '🧹', hint: 'Finish every target on a day with 3 or more', goal: 1, value: (s) => s.perfectDays },
  { id: 'perfect-week', name: 'Week conquered', emoji: '👑', hint: 'Finish every weekly target in a week with 3 or more', goal: 1, value: (s) => s.perfectWeeks },
  { id: 'early-bird', name: 'Early bird', emoji: '🌅', hint: 'Finish 5 targets before 9am', goal: 5, value: (s) => s.earlyBirds },
  { id: 'checklist', name: 'Step by step', emoji: '🪜', hint: 'Tick off 10 checklist steps', goal: 10, value: (s) => s.steps },
  { id: 'focus-2h', name: 'In the zone', emoji: '🎯', hint: 'Focus for 2 hours in total', goal: 120, value: (s) => s.focusMin },
  { id: 'focus-10h', name: 'Deep work', emoji: '🧠', hint: 'Focus for 10 hours in total', goal: 600, value: (s) => s.focusMin },
  { id: 'habit', name: 'Habit builder', emoji: '🔁', hint: 'Complete 7 recurring targets', goal: 7, value: (s) => s.habitsDone },
  { id: 'logger', name: 'Penny tracker', emoji: '🧾', hint: 'Log expenses 7 days in a row', goal: 7, value: (s) => s.loggingStreak },
  { id: 'budget', name: 'Budget keeper', emoji: '💰', hint: 'Stay within the monthly budget 3 months in a row', goal: 3, value: (s) => s.underBudgetMonths },
  { id: 'mood', name: 'Self-aware', emoji: '🪞', hint: 'Check in on your mood 7 times', goal: 7, value: (s) => s.moods },
  { id: 'rest', name: 'Rested', emoji: '🛌', hint: 'Take a rest day', goal: 1, value: (s) => s.restDays },
]

export interface Achievement extends AchievementDef {
  progress: number
  unlocked: boolean
}

export interface Game {
  stats: Stats
  xp: XpBreakdown
  level: Level
  achievements: Achievement[]
}

export function computeGame(data: GameData, today: string, budget: number): Game {
  const stats = computeStats(data, today, budget)
  const xp = computeXp(data)
  return {
    stats,
    xp,
    level: levelInfo(xp.total),
    achievements: ACHIEVEMENTS.map((a) => {
      const v = a.value(stats)
      return { ...a, progress: Math.min(v, a.goal), unlocked: v >= a.goal }
    }),
  }
}
