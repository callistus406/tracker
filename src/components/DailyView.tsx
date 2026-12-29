'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { addDays, formatLong, isValidISO, today, weekStartOf } from '@/lib/dates'
import { useSnapshot } from '@/lib/useSnapshot'
import { useSyncVersion } from '@/lib/useSyncVersion'
import { useToast } from './Toast'
import { useTargets } from '@/lib/useTargets'
import { summarize } from './Progress'
import { PeriodNav } from './PeriodNav'
import { ShareLink } from './ShareLink'
import { TargetsPage } from './TargetsPage'
import { WeekStrip } from './WeekStrip'
import { JournalCard, ScheduleCard } from './DayExtras'

export default function DailyView() {
  const pathname = usePathname()
  const raw = useSearchParams().get('date')
  const date = isValidISO(raw) ? raw : today()
  // pushState (which Next syncs into useSearchParams) switches days instantly; router.push would fetch from the network.
  const go = (d: string) => window.history.pushState(null, '', d === today() ? pathname : `${pathname}?date=${d}`)

  const t = useTargets(api.daily, date)
  const toast = useToast()
  const snap = useSnapshot()
  const isRest = !!snap?.marks.some((m) => m.type === 'rest' && m.key === date)
  const toggleRest = async () => {
    try {
      if (isRest) await api.marks.clear('rest', date)
      else await api.marks.setRest(date)
      toast(isRest ? 'Rest day removed' : 'Rest day: your streak is safe')
    } catch (e) {
      toast((e as Error).message)
    }
  }

  // Per-day totals for the week strip; the open day is computed live from the list.
  const weekStart = weekStartOf(date)
  const [week, setWeek] = useState<Record<string, { total: number; completed: number }>>({})
  const count = t.items.length
  const version = useSyncVersion()
  useEffect(() => {
    api.history
      .daily(weekStart, addDays(weekStart, 6))
      .then((rows) => setWeek(Object.fromEntries(rows.map((r) => [r.key, r]))))
      .catch(() => {})
  }, [weekStart, count, version])
  const live = summarize(t.items)

  // Titles of this week's weekly targets, so a daily target can show which one it counts toward.
  const [goals, setGoals] = useState<Record<string, string>>({})
  useEffect(() => {
    api.weekly
      .list(weekStart)
      .then((rows) => setGoals(Object.fromEntries(rows.map((r) => [r._id, r.title]))))
      .catch(() => {})
  }, [weekStart, version])

  return (
    <TargetsPage
      t={t}
      adapter={api.daily}
      meta={(i) => [...(i.goalId && goals[i.goalId] ? [`↗ ${goals[i.goalId]}`] : []), ...(i.ruleId ? ['↻ repeats'] : [])]}
      periodKey={date}
      noun="day"
      onStep={(dir) => go(addDays(date, dir))}
      heading={
        <div>
          <p className="text-sm text-muted">Daily targets{date === today() && ' · Today'}</p>
          <h1 className="text-2xl font-semibold">{formatLong(date)}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {date <= today() && (
              <button
                onClick={toggleRest}
                aria-pressed={isRest}
                title="One a week. It keeps your streak going without counting toward it."
                className={`rounded-full px-3 py-1.5 text-xs ${isRest ? 'bg-accent-soft font-medium text-accent' : 'border border-line text-muted hover:bg-line/50'}`}
              >
                {isRest ? '🛌 Rest day · undo' : '🛌 Make this a rest day'}
              </button>
            )}
            <ShareLink from={weekStart} to={addDays(weekStart, 6)} />
          </div>
        </div>
      }
      nav={
        <PeriodNav
          onPrev={() => go(addDays(date, -1))}
          onNext={() => go(addDays(date, 1))}
          onCurrent={() => go(today())}
          currentLabel="Today"
          isCurrent={date === today()}
          pickerLabel="Pick a date"
          pickerValue={date}
          onPick={go}
        />
      }
      strip={
        <>
          <WeekStrip
            weekStart={weekStart}
            selected={date}
            days={{ ...week, [date]: { total: live.total, completed: live.completed } }}
            onSelect={go}
          />
          <ScheduleCard items={t.items} />
          <JournalCard date={date} />
        </>
      }
    />
  )
}
