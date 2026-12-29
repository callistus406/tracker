// The "what do I need to know today" summary: pure, built from what is on the device.
import type { DailyTarget, Mark, Rule, WeeklyTarget } from '@/types'
import { addDays, weekStartOf } from './dates'
import { buildSchedule } from './schedule'
import { habitStats, inboxItems, isHabitRule, kindOf, upcomingDates } from './life'

export interface BriefingData {
  daily: DailyTarget[]
  weekly: WeeklyTarget[]
  rules: Rule[]
  marks: Mark[]
}

export interface BriefingLine {
  key: string
  text: string
  /** Where tapping the line goes. */
  href: string
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const when = (inDays: number) => (inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : `in ${inDays} days`)

/** `hour` is the local hour (0–23); it only decides whether to nudge about the journal. */
export function buildBriefing(data: BriefingData, today: string, hour: number): BriefingLine[] {
  const lines: BriefingLine[] = []
  const inbox = new Set(inboxItems(data.daily).map((t) => t._id))
  // Inbox items are not part of today's plan; they have their own line.
  const planned = data.daily.filter((t) => t.date === today && !inbox.has(t._id))
  const open = planned.filter((t) => t.status !== 'completed')

  if (planned.length) {
    lines.push({ key: 'today', text: open.length ? `${plural(open.length, 'target')} left today, ${planned.length - open.length} done.` : `All ${plural(planned.length, 'target')} done today. Nice.`, href: '/daily' })
    const next = buildSchedule(open).find((b) => !b.done)
    if (next) lines.push({ key: 'next', text: `First on the schedule: ${next.start}${next.end ? `–${next.end}` : ''} ${next.title}`, href: '/daily' })
  } else {
    lines.push({ key: 'today', text: 'Nothing planned today yet.', href: '/daily' })
  }

  const yesterday = addDays(today, -1)
  const slipped = data.daily.filter((t) => t.date === yesterday && t.status !== 'completed' && !t.carry && !inbox.has(t._id))
  if (slipped.length) lines.push({ key: 'slipped', text: `${plural(slipped.length, 'target')} from yesterday didn’t get done.`, href: `/daily?date=${yesterday}` })

  const habits = data.rules.filter(isHabitRule)
  if (habits.length) {
    const stats = habits.map((r) => ({ r, s: habitStats(r, data.daily, today) })).filter((x) => x.s.doneToday === false)
    if (stats.length) {
      const risk = stats.filter((x) => x.s.streak >= 3).sort((a, b) => b.s.streak - a.s.streak)[0]
      lines.push({ key: 'habits', text: `${plural(stats.length, 'habit')} to do today${risk ? `. Keep “${risk.r.title}” going: ${risk.s.streak}-day streak` : ''}.`, href: '/life?tab=habits' })
    }
  }

  for (const u of upcomingDates(data.rules, today, 7).slice(0, 3)) {
    lines.push({ key: `date-${u.rule._id}`, text: `${kindOf(u.rule).emoji} ${u.rule.title} ${when(u.inDays)}.`, href: '/life?tab=dates' })
  }

  if (inbox.size) lines.push({ key: 'inbox', text: `${plural(inbox.size, 'item')} in your inbox.`, href: '/life?tab=inbox' })

  const week = weekStartOf(today)
  const weeklyOpen = data.weekly.filter((t) => t.weekStartDate === week && t.status !== 'completed')
  if (weeklyOpen.length) lines.push({ key: 'week', text: `${plural(weeklyOpen.length, 'weekly target')} still open this week.`, href: '/weekly' })

  if (hour >= 18 && !data.marks.some((m) => m.type === 'journal' && m.key === today)) {
    lines.push({ key: 'journal', text: 'Write a line in today’s journal.', href: '/daily' })
  }
  return lines
}

export const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening')
