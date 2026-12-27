'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { formatShort, today, weekStartOf } from '@/lib/dates'
import { computeGame, XP } from '@/lib/game'
import { insights } from '@/lib/insights'
import { DEFAULT_SPEND, loadSpend, money, type SpendSettings } from '@/lib/spend'
import { useSnapshot } from '@/lib/useSnapshot'
import { ProgressBar } from './Progress'
import { useToast } from './Toast'

const card = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'

/** Level, streaks, badges and what the data says about your habits. */
export default function ProgressView() {
  const snap = useSnapshot()
  const toast = useToast()
  const [cfg, setCfg] = useState<SpendSettings>(DEFAULT_SPEND)
  useEffect(() => setCfg(loadSpend()), [])
  if (!snap) return <div className="h-40 animate-pulse rounded-2xl bg-line/60" />

  const day = today()
  const game = computeGame(snap, day, cfg.budget)
  const { level, xp, stats } = game
  const tips = insights(snap, day, (n) => money(n, cfg.currency))
  const unlocked = game.achievements.filter((a) => a.unlocked).length
  const weekRest = snap.marks.find((m) => m.type === 'rest' && weekStartOf(m.key) === weekStartOf(day))

  const toggleRest = async () => {
    try {
      if (weekRest) await api.marks.clear('rest', weekRest.key)
      else await api.marks.setRest(day)
      toast(weekRest ? 'Rest day removed' : 'Rest day taken: your streak is safe')
    } catch (e) {
      toast((e as Error).message)
    }
  }

  const rows: [string, number, string][] = [
    ['Completed targets', xp.targets, `${XP.target} each, ${XP.weekly} for weekly ones`],
    ['Subtasks done', xp.steps, `${XP.step} each`],
    ['Focus time', xp.focus, `${XP.perFiveFocusMin} per 5 minutes`],
    ['Full days and weeks', xp.bonuses, `${XP.fullDay} for a finished day of 2+, ${XP.fullWeek} for a finished week`],
    ['Logging expenses', xp.logging, `${XP.loggedDay} per day logged`],
    ['Mood check-ins', xp.moods, `${XP.mood} each`],
  ]

  return (
    <div data-wide className="space-y-4">
      <h1 className="text-2xl font-semibold">Progress</h1>

      <section className={card} aria-label="Level">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Level {level.level}</p>
            <p className="text-2xl font-semibold">{level.title}</p>
          </div>
          <p className="text-sm tabular-nums text-muted">{level.xp} XP</p>
        </div>
        <div className="mt-3"><ProgressBar percent={(level.into / level.span) * 100} label="Progress to the next level" /></div>
        <p className="mt-2 text-xs text-muted">{level.span - level.into} XP to level {level.level + 1}</p>
        <details className="mt-3">
          <summary className="cursor-pointer py-1 text-sm font-medium text-accent">How XP is earned</summary>
          <ul className="mt-2 divide-y divide-line text-sm">
            {rows.map(([label, value, hint]) => (
              <li key={label} className="flex items-baseline justify-between gap-3 py-2">
                <span>
                  {label}
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
                <span className="tabular-nums">{value}</span>
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className={card} aria-label="Streak">
        <div className="grid grid-cols-2 gap-3 text-center">
          <div>
            <p className="text-3xl font-semibold">🔥 {stats.currentStreak}</p>
            <p className="text-xs text-muted">Day streak</p>
          </div>
          <div>
            <p className="text-3xl font-semibold">🏆 {stats.bestStreak}</p>
            <p className="text-xs text-muted">Best streak</p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-line/40 px-3 py-2.5">
          <p className="text-sm">
            {weekRest ? `Rest day this week: ${formatShort(weekRest.key)}` : 'One rest day a week keeps your streak alive.'}
          </p>
          <button onClick={toggleRest} className="shrink-0 rounded-xl border border-line px-3 py-2 text-sm hover:bg-line/50">
            {weekRest ? 'Undo' : 'Rest today'}
          </button>
        </div>
      </section>

      <section className={card} aria-label="Badges">
        <h2 className="font-semibold">Badges <span className="font-normal text-muted">· {unlocked} of {game.achievements.length}</span></h2>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {game.achievements.map((a) => (
            <li key={a.id} className={`rounded-xl border p-3 ${a.unlocked ? 'border-accent bg-accent-soft' : 'border-line'}`}>
              <p className={`text-2xl ${a.unlocked ? '' : 'opacity-30 grayscale'}`} aria-hidden>{a.emoji}</p>
              <p className="mt-1 text-sm font-medium">{a.name}</p>
              <p className="text-xs text-muted">{a.hint}</p>
              {!a.unlocked && (
                <p className="mt-1.5 text-xs tabular-nums text-muted" aria-label={`${a.progress} of ${a.goal}`}>
                  {a.progress}/{a.goal}
                </p>
              )}
              {a.unlocked && <p className="mt-1.5 text-xs font-medium text-accent">Unlocked</p>}
            </li>
          ))}
        </ul>
      </section>

      <section className={card} aria-label="Insights">
        <h2 className="font-semibold">Insights</h2>
        {tips.length === 0 ? (
          <p className="mt-1 text-sm text-muted">A few more days of targets, tags and mood check-ins and patterns will show up here.</p>
        ) : (
          <ul className="mt-2 space-y-2 text-sm">
            {tips.map((t) => (
              <li key={t} className="flex gap-2"><span aria-hidden>💡</span><span>{t}</span></li>
            ))}
          </ul>
        )}
      </section>

      <Link href="/year" className={`${card} block hover:border-accent`}>
        <p className="font-semibold">Year in review →</p>
        <p className="text-sm text-muted">Your totals, best streak and busiest weekday for the year.</p>
      </Link>
    </div>
  )
}
