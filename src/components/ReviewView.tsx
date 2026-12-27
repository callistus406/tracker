'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { addDays, currentWeekStart, formatRange, formatShort, isValidISO, parseISO, weekEndOf, weekNumber, weekStartOf } from '@/lib/dates'
import { DEFAULT_SPEND, loadSpend, money, sumOf, type SpendSettings } from '@/lib/spend'
import { useSyncVersion } from '@/lib/useSyncVersion'
import type { DailyTarget, Expense, WeeklyTarget } from '@/types'
import { BarChart } from './Charts'
import { PeriodNav } from './PeriodNav'
import { ProgressBar, summarize } from './Progress'
import { useToast } from './Toast'

interface Review {
  weekly: WeeklyTarget[]
  daily: DailyTarget[]
  spent: number
  spentBefore: number
  expenses: Expense[]
}

/** How the week went: what got done, what slipped, spending, and a place to plan the next week. */
export default function ReviewView() {
  const pathname = usePathname()
  const raw = useSearchParams().get('week')
  const start = isValidISO(raw) ? weekStartOf(raw) : currentWeekStart()
  const end = weekEndOf(start)
  const next = addDays(start, 7)
  const toast = useToast()
  const version = useSyncVersion()
  const [r, setR] = useState<Review | null>(null)
  const [cfg, setCfg] = useState<SpendSettings>(DEFAULT_SPEND)
  const [plan, setPlan] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const go = (d: string) => {
    const s = weekStartOf(d)
    window.history.pushState(null, '', s === currentWeekStart() ? pathname : `${pathname}?week=${s}`)
  }

  useEffect(() => setCfg(loadSpend()), [])
  useEffect(() => {
    let stale = false
    setError(null)
    Promise.all([
      api.weekly.list(start),
      Promise.all(Array.from({ length: 7 }, (_, i) => api.daily.list(addDays(start, i)))),
      api.expenses.list(start, end),
      api.expenses.list(addDays(start, -7), addDays(start, -1)),
    ])
      .then(([weekly, days, expenses, before]) => {
        if (!stale) setR({ weekly, daily: days.flat(), expenses, spent: sumOf(expenses), spentBefore: sumOf(before) })
      })
      .catch((e: Error) => !stale && setError(e.message))
    return () => {
      stale = true
    }
  }, [start, end, version, tick])

  const moveUnfinished = async () => {
    const open = r!.weekly.filter((t) => t.status !== 'completed')
    try {
      for (const t of open) await api.weekly.update(t._id, { period: next })
      toast(`Moved ${open.length} to ${formatRange(next, weekEndOf(next))}`)
      setTick((n) => n + 1)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const planNext = async (e: FormEvent) => {
    e.preventDefault()
    const lines = plan.split('\n').map((l) => l.trim()).filter(Boolean)
    if (!lines.length) return
    try {
      for (const title of lines) await api.weekly.create(next, { title, description: '' })
      setPlan('')
      toast(`Added ${lines.length} ${lines.length === 1 ? 'target' : 'targets'} for next week`)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const w = r && summarize(r.weekly)
  const d = r && summarize(r.daily)
  const slippedWeekly = r?.weekly.filter((t) => t.status !== 'completed') ?? []
  const slippedDaily = r?.daily.filter((t) => t.status !== 'completed') ?? []
  const delta = r ? r.spent - r.spentBefore : 0

  return (
    <div data-wide className="space-y-4">
      <div>
        <p className="text-sm text-muted">Weekly review{start === currentWeekStart() && ' · This week'}</p>
        <h1 className="text-2xl font-semibold">Week {weekNumber(start)}</h1>
        <p className="text-muted">{formatRange(start, end)}</p>
      </div>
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

      {error && <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
      {!r && !error && <div className="h-40 animate-pulse rounded-2xl bg-line/60" />}

      {r && w && d && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <section className="rounded-2xl border border-line bg-surface p-4" aria-label="Weekly targets">
              <p className="text-sm text-muted">Weekly targets</p>
              <p className="text-2xl font-semibold">{w.total ? `${w.completed} of ${w.total} done` : 'None planned'}</p>
              <div className="mt-2"><ProgressBar percent={w.percent} label="Weekly targets done" /></div>
            </section>
            <section className="rounded-2xl border border-line bg-surface p-4" aria-label="Daily targets">
              <p className="text-sm text-muted">Daily targets</p>
              <p className="text-2xl font-semibold">{d.total ? `${d.completed} of ${d.total} done` : 'None planned'}</p>
              <div className="mt-2"><ProgressBar percent={d.percent} label="Daily targets done" /></div>
            </section>
          </div>

          <BarChart
            caption="Daily completion"
            max={100}
            bars={Array.from({ length: 7 }, (_, i) => {
              const day = addDays(start, i)
              const s = summarize(r.daily.filter((t) => t.date === day))
              return { label: parseISO(day).toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2), value: s.percent, title: s.total ? `${Math.round(s.percent)}%` : 'nothing planned' }
            })}
          />

          {(() => {
            const minutes = Array.from({ length: 7 }, (_, i) => r.daily.filter((t) => t.date === addDays(start, i)).reduce((n, t) => n + (t.focusMin ?? 0), 0))
            const total = minutes.reduce((n, m) => n + m, 0) + r.weekly.reduce((n, t) => n + (t.focusMin ?? 0), 0)
            if (!total) return null
            return (
              <BarChart
                caption={`Focus time · ${Math.floor(total / 60)}h ${total % 60}m this week`}
                bars={minutes.map((m, i) => ({ label: parseISO(addDays(start, i)).toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2), value: m, title: `${m} min` }))}
              />
            )
          })()}

          <section className="rounded-2xl border border-line bg-surface p-4" aria-label="What slipped">
            <h2 className="font-semibold">What slipped</h2>
            {slippedWeekly.length + slippedDaily.length === 0 ? (
              <p className="mt-1 text-sm text-muted">{w.total + d.total ? 'Nothing. Everything planned was finished.' : 'Nothing was planned this week.'}</p>
            ) : (
              <>
                {slippedWeekly.length > 0 && (
                  <>
                    <p className="mt-2 text-sm text-muted">Weekly</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                      {slippedWeekly.map((t) => <li key={t._id} className="wrap-anywhere">{t.title}</li>)}
                    </ul>
                    <button onClick={moveUnfinished} className="mt-3 rounded-xl border border-line px-4 py-2.5 text-sm hover:bg-line/50">
                      Move {slippedWeekly.length} to next week
                    </button>
                  </>
                )}
                {slippedDaily.length > 0 && (
                  <>
                    <p className="mt-3 text-sm text-muted">Daily ({slippedDaily.length})</p>
                    <ul className="mt-1 space-y-0.5 text-sm">
                      {slippedDaily.slice(0, 8).map((t) => (
                        <li key={t._id} className="wrap-anywhere">
                          <Link href={`/daily?date=${t.date}`} className="hover:underline">{t.title}</Link>
                          <span className="text-muted"> · {formatShort(t.date)}</span>
                        </li>
                      ))}
                      {slippedDaily.length > 8 && <li className="text-xs text-muted">+ {slippedDaily.length - 8} more</li>}
                    </ul>
                  </>
                )}
              </>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-4" aria-label="Spending">
            <h2 className="font-semibold">Spending</h2>
            <p className="mt-1 text-2xl font-semibold tabular-nums wrap-anywhere">{money(r.spent, cfg.currency)}</p>
            <p className="mt-1 text-sm text-muted">
              {r.spent === 0 && r.spentBefore === 0
                ? 'Nothing logged this week or the week before.'
                : delta === 0
                  ? 'The same as the week before.'
                  : `${money(Math.abs(delta), cfg.currency)} ${delta > 0 ? 'more' : 'less'} than the week before (${money(r.spentBefore, cfg.currency)}).`}
            </p>
          </section>

          <form onSubmit={planNext} className="rounded-2xl border border-line bg-surface p-4">
            <label className="block">
              <span className="font-semibold">Plan next week</span>
              <span className="mt-0.5 block text-sm text-muted">{formatRange(next, weekEndOf(next))} · one target per line</span>
              <textarea
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                rows={4}
                placeholder={'Finish the report\nCall the dentist'}
                className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-3 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
            </label>
            <div className="mt-3 flex items-center justify-between gap-3">
              <Link href={`/weekly?week=${next}`} className="text-sm font-medium text-accent hover:underline">Open next week →</Link>
              <button disabled={!plan.trim()} className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-40">
                Add targets
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  )
}
