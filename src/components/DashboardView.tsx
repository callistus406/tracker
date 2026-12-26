'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { api, hasData, lastBackup } from '@/lib/api'
import { syncStatus } from '@/lib/sync'
import { anyEnabled, loadSettings } from '@/lib/reminders'
import { loadSpend, money, monthBounds, monthKey, sumOf, DEFAULT_SPEND, type SpendSettings } from '@/lib/spend'
import { useExpenses } from '@/lib/useExpenses'
import { currentWeekStart, formatLong, formatRange, now, today, weekEndOf, weekNumber } from '@/lib/dates'
import { useTargets, type TargetsApi } from '@/lib/useTargets'
import type { Target } from '@/types'
import { finishWelcome, loadHidden, welcomeDone, type DashCard } from '@/lib/dashboard'
import { FocusPick, IntentionCard, LearnCard, LevelCard, MoodCard, OnThisDay } from './DashboardCards'
import { IconSearch, IconSliders } from './Icons'
import { ProgressBar, summarize } from './Progress'
import { TargetCheck } from './TargetCheck'

function Card<T extends Target>({
  title,
  subtitle,
  t,
  href,
  cta,
  empty,
}: {
  title: string
  subtitle: string
  t: TargetsApi<T>
  href: string
  cta: string
  empty: string
}) {
  const s = summarize(t.items)
  const open = t.items.filter((i) => i.status !== 'completed')
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        <p className="text-2xl font-semibold">{s.percent}%</p>
      </div>
      <div className="mt-3">
        <ProgressBar percent={s.percent} />
        <p className="mt-2 text-xs text-muted">
          {s.completed} of {s.total} completed · {s.remaining} remaining
        </p>
      </div>

      <div className="mt-4 flex-1">
        {t.loading ? (
          <div className="h-12 animate-pulse rounded-xl bg-line/60" />
        ) : t.error ? (
          <p className="text-sm text-danger">{t.error}</p>
        ) : s.total === 0 ? (
          <p className="text-sm text-muted">{empty}</p>
        ) : open.length === 0 ? (
          <p className="text-sm text-muted">All done. Nice work.</p>
        ) : (
          <ul className="space-y-2.5">
            {open.slice(0, 4).map((i) => (
              <li key={i._id} className="flex items-center gap-3">
                <TargetCheck status={i.status} title={i.title} onToggle={() => t.setStatus(i._id, 'completed')} />
                <span className="min-w-0 flex-1 truncate text-sm">{i.title}</span>
              </li>
            ))}
            {open.length > 4 && <li className="text-xs text-muted">+ {open.length - 4} more</li>}
          </ul>
        )}
      </div>

      <Link href={href} className="-mb-2 mt-2 inline-block self-start py-2 text-sm font-medium text-accent hover:underline">
        {cta} →
      </Link>
    </section>
  )
}

export default function DashboardView() {
  const date = today()
  const week = currentWeekStart()
  const daily = useTargets(api.daily, date)
  const weekly = useTargets(api.weekly, week)
  const hour = now().getHours()
  const { from, to } = monthBounds(monthKey(date))
  const spent = useExpenses(from, to)
  const [cfg, setCfg] = useState<SpendSettings>(DEFAULT_SPEND)
  const monthTotal = sumOf(spent.items)
  const todayTotal = sumOf(spent.items.filter((e) => e.date === date))

  // Without sync, data lives only on this phone: gently remind to back up every couple of weeks.
  const [needsBackup, setNeedsBackup] = useState(false)
  useEffect(() => {
    setCfg(loadSpend())
    const last = lastBackup()
    setNeedsBackup(!syncStatus().connected && hasData() && (!last || Date.now() - last > 14 * 86_400_000))
    try {
      setNudge(!anyEnabled(loadSettings()) && !localStorage.getItem('tt-nudge-reminders'))
    } catch {}
  }, [])
  const [nudge, setNudge] = useState(false)
  const [hidden, setHidden] = useState<DashCard[]>([])
  const [welcome, setWelcome] = useState(false)
  useEffect(() => {
    setHidden(loadHidden())
    setWelcome(!welcomeDone() && !hasData())
  }, [])
  const show = (c: DashCard) => !hidden.includes(c)

  return (
    <div data-wide className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">{formatLong(date)}</p>
          <h1 className="text-2xl font-semibold">{hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}</h1>
        </div>
        <div className="-m-1 flex shrink-0 md:hidden">
          <Link href="/search" aria-label="Search" className="rounded-xl p-3 text-muted hover:bg-line/50">
            <IconSearch />
          </Link>
          <Link href="/settings" aria-label="Settings" className="rounded-xl p-3 text-muted hover:bg-line/50">
            <IconSliders />
          </Link>
        </div>
      </div>
      {needsBackup && (
        <Link href="/settings#backup" className="flex items-center justify-between gap-3 rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn">
          <span>Your data is only on this phone. Save a backup.</span>
          <span className="shrink-0 font-semibold">Back up →</span>
        </Link>
      )}
      {nudge && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-sm">
          <Link href="/settings#rem" className="flex-1 text-accent">
            <span className="font-semibold">Get reminders</span> for your day and week →
          </Link>
          <button
            aria-label="Dismiss"
            className="-m-2 p-2 text-muted"
            onClick={() => {
              setNudge(false)
              try {
                localStorage.setItem('tt-nudge-reminders', '1')
              } catch {}
            }}
          >
            ✕
          </button>
        </div>
      )}
      {welcome && (
        <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-labelledby="welcome">
          <h2 id="welcome" className="font-semibold">Welcome 👋</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Add a target on Daily. Quick add understands “gym tomorrow 6pm #health”.</li>
            <li>Swipe left or right on Daily and Weekly to change the day or week.</li>
            <li>Finish targets to earn XP, build streaks and unlock badges.</li>
            <li>Your data stays on this device. Back it up or connect sync in Settings.</li>
          </ul>
          <div className="mt-3 flex gap-2">
            <Link href="/daily" onClick={finishWelcome} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg">Add my first target</Link>
            <button
              onClick={() => {
                finishWelcome()
                setWelcome(false)
              }}
              className="rounded-xl px-4 py-2.5 text-sm text-muted hover:bg-line/50"
            >
              Got it
            </button>
          </div>
        </section>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card
          title="Today"
          subtitle={formatLong(date)}
          t={daily}
          href="/daily"
          cta="Open Daily Targets"
          empty="No targets for today yet. Add one to get going."
        />
        <Card
          title={`Week ${weekNumber(week)}`}
          subtitle={formatRange(week, weekEndOf(week))}
          t={weekly}
          href="/weekly"
          cta="Open Weekly Targets"
          empty="No targets for this week yet."
        />
      </div>
      {show('focus') && <FocusPick />}
      {show('level') && <LevelCard />}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {show('spending') && <Link href="/expenses" className="block rounded-2xl border border-line bg-surface p-4 hover:border-accent sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-semibold">Spending</h2>
            <p className="text-sm text-muted">This month</p>
          </div>
          <p className="text-2xl font-semibold tabular-nums wrap-anywhere">{spent.loading ? '…' : money(monthTotal, cfg.currency)}</p>
        </div>
        {cfg.budget > 0 && (
          <div className="mt-3">
            <ProgressBar percent={Math.min(100, (monthTotal / cfg.budget) * 100)} />
            <p className="mt-2 text-xs text-muted">
              {monthTotal > cfg.budget ? `${money(monthTotal - cfg.budget, cfg.currency)} over` : `${money(cfg.budget - monthTotal, cfg.currency)} left`} of{' '}
              {money(cfg.budget, cfg.currency)}
            </p>
          </div>
        )}
        <p className="mt-3 text-sm text-accent">
          {todayTotal > 0 ? `${money(todayTotal, cfg.currency)} today · ` : ''}Open Expenses →
        </p>
      </Link>}
      {show('learn') && <LearnCard />}
      {show('mood') && <MoodCard />}
      {show('intention') && <IntentionCard />}
      {show('onthisday') && <OnThisDay />}
      </div>
    </div>
  )
}
