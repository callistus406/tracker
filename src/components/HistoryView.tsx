'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { BarChart, Heatmap, type Cell } from '@/components/Charts'
import { ProgressBar } from '@/components/Progress'
import { api } from '@/lib/api'
import { restDays, streaks } from '@/lib/game'
import { addDays, currentWeekStart, formatRange, formatShort, parseISO, today, weekEndOf, weekNumber } from '@/lib/dates'
import { useSyncVersion } from '@/lib/useSyncVersion'
import type { Summary } from '@/types'

type Tab = 'daily' | 'weekly'

const pct = (done: number, total: number) => (total ? `${Math.round((done / total) * 100)}%` : '–')
const sum = (rows: Summary[]) => ({
  done: rows.reduce((n, r) => n + r.completed, 0),
  total: rows.reduce((n, r) => n + r.total, 0),
})

const WEEKS_SHOWN = 12

/** Last 12 weeks, Monday first, one cell per day. */
function heatmapWeeks(rows: Summary[]): Cell[][] {
  const byKey = new Map(rows.map((r) => [r.key, r]))
  const first = addDays(currentWeekStart(), -7 * (WEEKS_SHOWN - 1))
  return Array.from({ length: WEEKS_SHOWN }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(first, w * 7 + d)
      const r = byKey.get(date)
      return { date, percent: date > today() || !r?.total ? null : r.percent }
    }),
  )
}

/** Small at-a-glance numbers; daily and weekly records are never mixed. */
function stats(tab: Tab, rows: Summary[], rests: Set<string>): [string, string][] {
  const byKey = new Map(rows.map((r) => [r.key, r]))
  const full = (r?: Summary) => !!r && r.total > 0 && r.completed === r.total
  const all = sum(rows)
  if (tab === 'daily') {
    // Rest days and a day still in progress never break a streak (see lib/game.ts).
    const { current, best } = streaks(new Map(rows.map((r) => [r.key, { total: r.total, done: r.completed }])), rests, today())
    const week = sum(rows.filter((r) => r.key >= addDays(today(), -6)))
    return [['Day streak', String(current)], ['Best streak', String(best)], ['Last 7 days', pct(week.done, week.total)], ['Completed', String(all.done)]]
  }
  const recent = sum(rows.filter((r) => r.key >= addDays(currentWeekStart(), -21)))
  return [
    ['Weeks fully done', String(rows.filter(full).length)],
    ['Last 4 weeks', pct(recent.done, recent.total)],
    ['Completed', String(all.done)],
  ]
}

const PAGE = 30

export default function HistoryView() {
  const [tab, setTab] = useState<Tab>('daily')
  const [rows, setRows] = useState<Summary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // A long history is shown in pages so the screen stays short on a phone.
  const [shown, setShown] = useState(PAGE)
  const version = useSyncVersion()
  const [rests, setRests] = useState<Set<string>>(new Set())

  useEffect(() => {
    api.marks.list().then((m) => setRests(restDays(m)))
  }, [version])

  useEffect(() => {
    setRows(null)
    setError(null)
    api.history[tab]().then(setRows).catch((e: Error) => setError(e.message))
  }, [tab, version])

  return (
    <div data-wide className="space-y-4">
      <h1 className="text-2xl font-semibold">History</h1>
      <div className="flex rounded-xl border border-line bg-surface p-0.5 text-sm sm:inline-flex">
        {(['daily', 'weekly'] as const).map((t) => (
          <button
            key={t}
            onClick={() => {
              setTab(t)
              setShown(PAGE)
            }}
            aria-pressed={tab === t}
            className={`min-w-0 flex-1 rounded-lg px-3 py-2.5 sm:flex-none sm:px-5 ${tab === t ? 'bg-accent font-medium text-accent-fg' : 'text-muted hover:bg-line/50'}`}
          >
            {t === 'daily' ? 'Daily' : 'Weekly'}
          </button>
        ))}
      </div>

      {error && <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
      {!rows && !error && <p className="py-10 text-center text-sm text-muted">Loading…</p>}
      {rows && rows.length > 0 && (
        <div className={`grid gap-2 ${tab === 'daily' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
          {stats(tab, rows, rests).map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-line bg-surface px-3 py-3 text-center">
              <p className="text-2xl font-semibold">{value}</p>
              <p className="text-xs text-muted">{label}</p>
            </div>
          ))}
        </div>
      )}
      {rows && rows.length > 0 && tab === 'daily' && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <BarChart
            caption="Completion, last 14 days"
            max={100}
            bars={Array.from({ length: 14 }, (_, i) => {
              const date = addDays(today(), i - 13)
              const r = rows.find((x) => x.key === date)
              return { label: String(parseISO(date).getDate()), value: r?.percent ?? 0, title: r?.total ? `${Math.round(r.percent)}%` : 'nothing planned' }
            })}
          />
          <Heatmap caption="Last 12 weeks" weeks={heatmapWeeks(rows)} legend="Darker = more of the day finished. Grey = nothing planned." />
        </div>
      )}
      {rows && rows.length > 0 && tab === 'weekly' && (
        <BarChart
          caption="Completion, last 12 weeks"
          max={100}
          bars={Array.from({ length: 12 }, (_, i) => {
            const start = addDays(currentWeekStart(), (i - 11) * 7)
            const r = rows.find((x) => x.key === start)
            return { label: String(weekNumber(start)), value: r?.percent ?? 0, title: r?.total ? `${Math.round(r.percent)}%` : 'nothing planned' }
          })}
        />
      )}
      {rows?.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line py-10 text-center text-muted">
          No {tab} records yet.
        </p>
      )}
      <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
        {rows?.slice(0, shown).map((r) => (
          <li key={r.key}>
            <Link
              href={tab === 'daily' ? `/daily?date=${r.key}` : `/weekly?week=${r.key}`}
              className="block rounded-2xl border border-line bg-surface p-4 hover:border-accent"
            >
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <p className="font-medium">
                  {tab === 'daily'
                    ? formatShort(r.key)
                    : `Week ${weekNumber(r.key)} · ${formatRange(r.key, weekEndOf(r.key))}`}
                </p>
                <p className="shrink-0 text-sm font-semibold">{r.percent}%</p>
              </div>
              <ProgressBar percent={r.percent} label={`${r.percent}% completed`} />
              <p className="mt-2 text-xs text-muted">
                {r.completed} of {r.total} completed · {r.remaining} remaining
              </p>
            </Link>
          </li>
        ))}
      </ul>
      {rows && rows.length > shown && (
        <button onClick={() => setShown(shown + PAGE)} className="w-full rounded-2xl border border-line bg-surface py-3 text-sm font-medium hover:bg-line/50">
          Show older ({rows.length - shown} more)
        </button>
      )}
    </div>
  )
}
