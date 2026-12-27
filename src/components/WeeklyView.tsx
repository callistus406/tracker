'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { addDays, currentWeekStart, formatRange, isValidISO, weekEndOf, weekNumber, weekStartOf } from '@/lib/dates'
import { useSyncVersion } from '@/lib/useSyncVersion'
import { useTargets } from '@/lib/useTargets'
import { PeriodNav } from './PeriodNav'
import { ShareLink } from './ShareLink'
import { TargetsPage } from './TargetsPage'

export default function WeeklyView() {
  const pathname = usePathname()
  const raw = useSearchParams().get('week')
  // Any date inside a week resolves to that week's Monday.
  const start = isValidISO(raw) ? weekStartOf(raw) : currentWeekStart()
  const go = (d: string) => {
    const s = weekStartOf(d)
    window.history.pushState(null, '', s === currentWeekStart() ? pathname : `${pathname}?week=${s}`)
  }
  const t = useTargets(api.weekly, start)

  // How many daily targets point at each weekly target, and how many of those are done.
  const version = useSyncVersion()
  const [goals, setGoals] = useState<Record<string, { done: number; total: number }>>({})
  useEffect(() => {
    api.goalProgress(start).then(setGoals).catch(() => {})
  }, [start, version, t.items])

  return (
    <TargetsPage
      t={t}
      adapter={api.weekly}
      periodKey={start}
      noun="week"
      meta={(i) => (goals[i._id] ? [`${goals[i._id].done}/${goals[i._id].total} daily done`] : [])}
      onStep={(dir) => go(addDays(start, dir * 7))}
      heading={
        <div>
          <p className="text-sm text-muted">Weekly targets{start === currentWeekStart() && ' · This week'}</p>
          <h1 className="text-2xl font-semibold">Week {weekNumber(start)}</h1>
          <p className="text-muted">{formatRange(start, weekEndOf(start))}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link href={`/review?week=${start}`} className="inline-block py-1 text-sm font-medium text-accent hover:underline">
              Weekly review →
            </Link>
            <ShareLink from={start} to={weekEndOf(start)} />
          </div>
        </div>
      }
      nav={
        <PeriodNav
          onPrev={() => go(addDays(start, -7))}
          onNext={() => go(addDays(start, 7))}
          onCurrent={() => go(currentWeekStart())}
          currentLabel="This week"
          isCurrent={start === currentWeekStart()}
          pickerLabel="Pick any date in a week"
          pickerValue={start}
          onPick={go}
        />
      }
    />
  )
}
